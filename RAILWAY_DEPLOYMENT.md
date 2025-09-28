# Railway Deployment Guide for Google Keep MCP Server

## Quick Deploy

[![Deploy on Railway](https://railway.app/button.svg)](https://railway.app/new/template)

## Manual Deployment Steps

### 1. Prerequisites

- Railway account
- Google Cloud Project with Keep API enabled
- OAuth2 credentials configured

### 2. Initial Setup

1. **Create a new Railway project**
   - Go to [Railway](https://railway.app)
   - Click "New Project"
   - Choose "Deploy from GitHub repo" or "Empty Project"

2. **Get your Railway domain**
   - In your Railway project, go to Settings
   - Find your public domain (e.g., `your-app.railway.app`)

3. **Update Google OAuth2 settings**
   - Go to [Google Cloud Console](https://console.cloud.google.com)
   - Navigate to APIs & Services > Credentials
   - Edit your OAuth2 client
   - Add Authorized redirect URI: `https://your-app.railway.app/oauth/callback`

### 3. Environment Variables

Add these environment variables in Railway:

```env
# Required - Google OAuth2
GOOGLE_CLIENT_ID=your-client-id.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=your-client-secret

# Optional - Will be auto-configured
GOOGLE_REDIRECT_URI=https://your-app.railway.app/oauth/callback

# Railway will auto-detect this
RAILWAY_ENVIRONMENT=production

# After first authentication, add these:
GOOGLE_ACCESS_TOKEN=your-access-token
GOOGLE_REFRESH_TOKEN=your-refresh-token
```

### 4. Deploy

#### Option A: Deploy via GitHub

1. Push your code to GitHub
2. Connect Railway to your GitHub repo
3. Railway will auto-deploy on push

#### Option B: Deploy via Railway CLI

```bash
# Install Railway CLI
npm i -g @railway/cli

# Login to Railway
railway login

# Link to your project
railway link

# Deploy
railway up
```

### 5. First-Time Authentication

1. After deployment, visit: `https://your-app.railway.app/auth`
2. Sign in with Google
3. Grant permissions for Google Keep
4. You'll receive tokens - add them as Railway environment variables:
   - `GOOGLE_ACCESS_TOKEN`
   - `GOOGLE_REFRESH_TOKEN`
5. Redeploy for changes to take effect

### 6. Service Configuration

Railway automatically handles:
- **Port**: Uses `PORT` environment variable (auto-assigned)
- **Build Command**: `npm install && npm run build`
- **Start Command**: `node dist/index.js`
- **Health Check**: Available at `/health`

### 7. Using with MCP Clients

Since Railway hosts HTTP services, you'll need an MCP HTTP transport adapter. For Claude Desktop or other MCP clients:

```json
{
  "mcpServers": {
    "google-keep": {
      "command": "npx",
      "args": ["mcp-http-client", "https://your-app.railway.app"],
      "env": {
        "API_KEY": "optional-api-key-for-security"
      }
    }
  }
}
```

## API Endpoints

When deployed on Railway, these HTTP endpoints are available:

- `GET /` - Server info
- `GET /health` - Health check
- `GET /auth` - Start OAuth flow
- `POST /oauth/callback` - OAuth callback handler

## Monitoring

Railway provides:
- Automatic restart on crashes
- Logs viewer in dashboard
- Metrics and monitoring
- Custom domains support

## Troubleshooting

### Token Expiry
If tokens expire, visit `/auth` again to re-authenticate.

### Rate Limits
Google Keep API has rate limits. Consider implementing caching if needed.

### Logs
Check Railway logs:
```bash
railway logs
```

## Security Notes

1. Keep environment variables secure
2. Consider adding API key authentication for production
3. Use HTTPS only (Railway provides this automatically)
4. Regularly rotate OAuth tokens

## Cost Optimization

- Railway's free tier includes 500 hours/month
- Use sleep/wake features for dev environments
- Monitor usage in Railway dashboard