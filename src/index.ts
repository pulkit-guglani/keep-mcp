#!/usr/bin/env node

import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  Tool,
} from '@modelcontextprotocol/sdk/types.js';
import { google } from 'googleapis';
import { OAuth2Client } from 'google-auth-library';
import * as fs from 'fs';
import * as path from 'path';
import * as readline from 'readline';
import dotenv from 'dotenv';

dotenv.config();

const keep = google.keep('v1');

interface Token {
  access_token?: string;
  refresh_token?: string;
  scope?: string;
  token_type?: string;
  expiry_date?: number;
}

class GoogleKeepServer {
  private server: Server;
  private auth: OAuth2Client | null = null;
  private SCOPES = ['https://www.googleapis.com/auth/keep'];
  private TOKEN_PATH = path.join(process.cwd(), 'token.json');

  constructor() {
    this.server = new Server(
      {
        name: 'google-keep-mcp',
        version: '1.0.0',
      },
      {
        capabilities: {
          tools: {},
        },
      }
    );

    this.setupHandlers();
  }

  private async authorize(): Promise<OAuth2Client> {
    if (this.auth) return this.auth;

    const client_id = process.env.GOOGLE_CLIENT_ID;
    const client_secret = process.env.GOOGLE_CLIENT_SECRET;
    const redirect_uri = process.env.GOOGLE_REDIRECT_URI || 'http://localhost';

    if (!client_id || !client_secret) {
      throw new Error('Missing required environment variables: GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET');
    }

    const oAuth2Client = new google.auth.OAuth2(
      client_id,
      client_secret,
      redirect_uri
    );

    try {
      const tokenContent = fs.readFileSync(this.TOKEN_PATH, 'utf-8');
      const token: Token = JSON.parse(tokenContent);
      oAuth2Client.setCredentials(token);
      this.auth = oAuth2Client;
      return oAuth2Client;
    } catch (error) {
      return await this.getNewToken(oAuth2Client);
    }
  }

  private async getNewToken(oAuth2Client: OAuth2Client): Promise<OAuth2Client> {
    const authUrl = oAuth2Client.generateAuthUrl({
      access_type: 'offline',
      scope: this.SCOPES,
    });

    console.error('Authorize this app by visiting this url:', authUrl);

    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
    });

    return new Promise((resolve, reject) => {
      rl.question('Enter the code from that page here: ', async (code) => {
        rl.close();
        try {
          const { tokens } = await oAuth2Client.getToken(code);
          oAuth2Client.setCredentials(tokens);

          fs.writeFileSync(this.TOKEN_PATH, JSON.stringify(tokens));
          console.error('Token stored to', this.TOKEN_PATH);

          this.auth = oAuth2Client;
          resolve(oAuth2Client);
        } catch (error) {
          reject(error);
        }
      });
    });
  }

  private setupHandlers() {
    this.server.setRequestHandler(ListToolsRequestSchema, async () => ({
      tools: this.getTools(),
    }));

    this.server.setRequestHandler(CallToolRequestSchema, async (request) => {
      const { name, arguments: args } = request.params;

      try {
        const auth = await this.authorize();

        switch (name) {
          case 'create_note':
            return await this.createNote(auth, args);
          case 'search_notes':
            return await this.searchNotes(auth, args);
          case 'get_notes_by_time':
            return await this.getNotesByTime(auth, args);
          default:
            throw new Error(`Unknown tool: ${name}`);
        }
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error);
        return {
          content: [
            {
              type: 'text',
              text: `Error: ${errorMessage}`,
            },
          ],
        };
      }
    });
  }

  private getTools(): Tool[] {
    return [
      {
        name: 'create_note',
        description: 'Create a new note in Google Keep',
        inputSchema: {
          type: 'object',
          properties: {
            title: {
              type: 'string',
              description: 'Title of the note',
            },
            text: {
              type: 'string',
              description: 'Content of the note',
            },
          },
          required: ['text'],
        },
      },
      {
        name: 'search_notes',
        description: 'Search for notes in Google Keep',
        inputSchema: {
          type: 'object',
          properties: {
            query: {
              type: 'string',
              description: 'Search query to find notes',
            },
          },
          required: ['query'],
        },
      },
      {
        name: 'get_notes_by_time',
        description: 'Get notes from a specific time period',
        inputSchema: {
          type: 'object',
          properties: {
            days: {
              type: 'number',
              description: 'Number of days to look back (default: 7, use 365 for past year)',
            },
          },
        },
      },
    ];
  }

  private async createNote(auth: OAuth2Client, args: any) {
    const { title, text } = args;

    try {
      const response = await keep.notes.create({
        auth,
        requestBody: {
          title: title || '',
          body: {
            text: {
              text: text,
            },
          },
        },
      });

      return {
        content: [
          {
            type: 'text',
            text: `Note created successfully! ID: ${response.data.name}`,
          },
        ],
      };
    } catch (error) {
      throw new Error(`Failed to create note: ${error}`);
    }
  }

  private async searchNotes(auth: OAuth2Client, args: any) {
    const { query } = args;

    try {
      const response = await keep.notes.list({
        auth,
        filter: query,
      });

      const notes = response.data.notes || [];

      if (notes.length === 0) {
        return {
          content: [
            {
              type: 'text',
              text: 'No notes found matching your search query.',
            },
          ],
        };
      }

      const notesText = notes.map((note: any) => {
        const title = note.title || 'Untitled';
        const text = note.body?.text?.text || '';
        const created = note.createTime ? new Date(note.createTime).toLocaleString() : 'Unknown';
        const modified = note.updateTime ? new Date(note.updateTime).toLocaleString() : 'Unknown';

        return `Title: ${title}
Content: ${text}
Created: ${created}
Modified: ${modified}
---`;
      }).join('\n\n');

      return {
        content: [
          {
            type: 'text',
            text: `Found ${notes.length} note(s):\n\n${notesText}`,
          },
        ],
      };
    } catch (error) {
      throw new Error(`Failed to search notes: ${error}`);
    }
  }

  private async getNotesByTime(auth: OAuth2Client, args: any) {
    const days = args.days || 7;

    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);

    try {
      const response = await keep.notes.list({
        auth,
      });

      const notes = response.data.notes || [];

      const filteredNotes = notes.filter((note: any) => {
        if (!note.updateTime) return false;
        const noteDate = new Date(note.updateTime);
        return noteDate >= startDate;
      });

      if (filteredNotes.length === 0) {
        return {
          content: [
            {
              type: 'text',
              text: `No notes found in the last ${days} day(s).`,
            },
          ],
        };
      }

      const notesText = filteredNotes.map((note: any) => {
        const title = note.title || 'Untitled';
        const text = note.body?.text?.text || '';
        const created = note.createTime ? new Date(note.createTime).toLocaleString() : 'Unknown';
        const modified = note.updateTime ? new Date(note.updateTime).toLocaleString() : 'Unknown';

        return `Title: ${title}
Content: ${text}
Created: ${created}
Modified: ${modified}
---`;
      }).join('\n\n');

      return {
        content: [
          {
            type: 'text',
            text: `Found ${filteredNotes.length} note(s) from the last ${days} day(s):\n\n${notesText}`,
          },
        ],
      };
    } catch (error) {
      throw new Error(`Failed to get notes by time: ${error}`);
    }
  }

  async run() {
    const transport = new StdioServerTransport();
    await this.server.connect(transport);
    console.error('Google Keep MCP Server is running');
  }
}

const server = new GoogleKeepServer();
server.run().catch(console.error);