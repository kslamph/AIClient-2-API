import * as fs from 'fs';
import * as path from 'path';
import * as http from 'http';
import * as crypto from 'crypto';
import open from 'open';
import axios from 'axios';

// OAuth Constants - Aligned with CLIProxyAPI
const IFLOW_AUTH_URL = 'https://iflow.cn/oauth';
const IFLOW_TOKEN_URL = 'https://iflow.cn/oauth/token';
const IFLOW_USER_INFO_URL = 'https://iflow.cn/api/oauth/getUserInfo';
const IFLOW_API_KEY_URL = 'https://platform.iflow.cn/api/openapi/apikey';
const IFLOW_API_BASE_URL = 'https://apis.iflow.cn/v1';

// Client Credentials - Aligned with CLIProxyAPI
const IFLOW_CLIENT_ID = '10009311001';
const IFLOW_CLIENT_SECRET = '4Z3YjXycVsQvyGF1etiNlIBB4RsqSDtW';

const DEFAULT_CALLBACK_PORT = 11451;

/**
 * iFlow OAuth2 Event Types
 */
export const IFlowOAuth2Event = {
    AuthProgress: 'iflow-oauth-auth-progress',
    AuthSuccess: 'iflow-oauth-auth-success',
    AuthFailure: 'iflow-oauth-auth-failure',
};

/**
 * iFlow OAuth2 Implementation
 * Handles PKCE-based OAuth2 flow for iFlow authentication
 */
export class IFlowOAuth2 {
    constructor(options = {}) {
        this.callbackPort = options.callbackPort || DEFAULT_CALLBACK_PORT;
        this.credsPath = options.credsPath || path.join(process.env.HOME || process.env.USERPROFILE, '.iflow', 'auth.json');
        this.credentials = null;
        this.pkceCodes = null;
        this.state = null;
        this.eventEmitter = options.eventEmitter;
    }

    /**
     * Generate PKCE codes
     */
    generatePKCECodes() {
        // Generate 96 random bytes for code verifier
        const verifier = crypto.randomBytes(96).toString('base64url');
        
        // Generate code challenge using SHA256
        const hash = crypto.createHash('sha256').update(verifier).digest();
        const challenge = hash.toString('base64url');
        
        this.pkceCodes = {
            code_verifier: verifier,
            code_challenge: challenge
        };
        
        return this.pkceCodes;
    }

    /**
     * Generate random state for CSRF protection
     */
    generateState() {
        this.state = crypto.randomBytes(32).toString('base64url');
        return this.state;
    }

    /**
     * Get OAuth authorization URL
     */
    getAuthUrl() {
        if (!this.pkceCodes) {
            this.generatePKCECodes();
        }
        if (!this.state) {
            this.generateState();
        }

        const redirectUri = `http://localhost:${this.callbackPort}/auth/callback`;
        const params = new URLSearchParams({
            client_id: IFLOW_CLIENT_ID,
            response_type: 'code',
            redirect_uri: redirectUri,
            scope: 'openid email profile offline_access',
            state: this.state,
            code_challenge: this.pkceCodes.code_challenge,
            code_challenge_method: 'S256'
        });

        return `${IFLOW_AUTH_URL}?${params.toString()}`;
    }

    /**
     * Start OAuth flow
     */
    async startOAuthFlow() {
        this.emit('progress', 'Initializing OAuth flow...');
        
        try {
            // Generate PKCE codes and state
            this.generatePKCECodes();
            this.generateState();
            
            // Get authorization URL
            const authUrl = this.getAuthUrl();
            
            this.emit('progress', 'Opening browser for authorization...');
            console.log(`\n=== iFlow OAuth2 Authorization ===`);
            console.log(`Opening browser for authorization...\n`);
            console.log(`Authorization URL: ${authUrl}\n`);
            
            // Open browser
            await open(authUrl);
            
            // Start local server to receive callback
            const result = await this.startCallbackServer();
            
            if (result.error) {
                throw new Error(`OAuth error: ${result.error}`);
            }
            
            // Exchange code for tokens
            this.emit('progress', 'Exchanging authorization code for tokens...');
            await this.exchangeCodeForTokens(result.code);
            
            // Fetch user info and API key
            this.emit('progress', 'Fetching user information...');
            await this.fetchUserInfo();
            
            // Save credentials
            await this.saveCredentials();
            
            this.emit('success', this.credentials);
            console.log(`\n=== iFlow OAuth2 Authorization Successful ===`);
            console.log(`Email: ${this.credentials.email || 'N/A'}`);
            console.log(`User ID: ${this.credentials.user_id || 'N/A'}`);
            console.log(`Credentials saved to: ${this.credsPath}\n`);
            
            return this.credentials;
        } catch (error) {
            this.emit('failure', error.message);
            console.error(`\n=== iFlow OAuth2 Authorization Failed ===`);
            console.error(`Error: ${error.message}\n`);
            throw error;
        }
    }

    /**
     * Start callback server
     */
    startCallbackServer() {
        return new Promise((resolve, reject) => {
            const server = http.createServer((req, res) => {
                if (req.url.startsWith('/auth/callback')) {
                    const url = new URL(req.url, `http://localhost:${this.callbackPort}`);
                    const code = url.searchParams.get('code');
                    const state = url.searchParams.get('state');
                    const error = url.searchParams.get('error');

                    // Send response
                    if (error) {
                        res.writeHead(200, { 'Content-Type': 'text/html' });
                        res.end(this.getErrorPage());
                    } else {
                        res.writeHead(200, { 'Content-Type': 'text/html' });
                        res.end(this.getSuccessPage());
                    }

                    // Close server
                    server.close(() => {
                        resolve({ code, state, error });
                    });
                }
            });

            server.listen(this.callbackPort, () => {
                console.log(`[iFlow OAuth] Callback server listening on http://localhost:${this.callbackPort}`);
            });

            server.on('error', (err) => {
                if (err.code === 'EADDRINUSE') {
                    reject(new Error(`Port ${this.callbackPort} is already in use. Please stop the process using this port.`));
                } else {
                    reject(err);
                }
            });

            // Timeout after 5 minutes
            setTimeout(() => {
                server.close(() => {
                    reject(new Error('OAuth callback timeout'));
                });
            }, 5 * 60 * 1000);
        });
    }

    /**
     * Exchange authorization code for tokens
     */
    async exchangeCodeForTokens(code) {
        const redirectUri = `http://localhost:${this.callbackPort}/auth/callback`;
        const params = new URLSearchParams({
            grant_type: 'authorization_code',
            client_id: IFLOW_CLIENT_ID,
            code: code,
            redirect_uri: redirectUri,
            code_verifier: this.pkceCodes.code_verifier
        });

        const response = await axios.post(IFLOW_TOKEN_URL, params, {
            headers: {
                'Content-Type': 'application/x-www-form-urlencoded',
                'Accept': 'application/json'
            }
        });

        if (response.status !== 200) {
            throw new Error(`Token exchange failed: ${response.status} - ${response.data}`);
        }

        const data = response.data;
        const expiresAt = new Date(Date.now() + (data.expires_in || 3600) * 1000).toISOString();

        this.credentials = {
            auth_type: 'oauth',
            access_token: data.access_token,
            refresh_token: data.refresh_token || null,
            expires_at: expiresAt,
            email: data.email || null,
            user_id: data.user_id || null,
            last_refresh: new Date().toISOString(),
            api_key: null,
            token_type: data.token_type || null,
            scope: data.scope || null,
            cred_type: 'iflow'
        };

        console.log(`[iFlow OAuth] Token exchange successful`);
    }

    /**
     * Fetch user info and API key
     */
    async fetchUserInfo() {
        if (!this.credentials || !this.credentials.access_token) {
            throw new Error('No access token available');
        }

        const url = `${IFLOW_USER_INFO_URL}?accessToken=${encodeURIComponent(this.credentials.access_token)}`;
        
        const response = await axios.get(url, {
            headers: {
                'Accept': 'application/json'
            }
        });

        if (response.status !== 200) {
            throw new Error(`Failed to fetch user info: ${response.status}`);
        }

        const userInfo = response.data;
        
        if (userInfo.apiKey) {
            this.credentials.api_key = userInfo.apiKey;
        }
        
        if (userInfo.email) {
            this.credentials.email = userInfo.email;
        } else if (userInfo.phone) {
            this.credentials.email = userInfo.phone;
        }
        
        if (userInfo.userId) {
            this.credentials.user_id = userInfo.userId;
        }

        console.log(`[iFlow OAuth] User info fetched successfully`);
    }

    /**
     * Refresh access token
     */
    async refreshToken() {
        if (!this.credentials || !this.credentials.refresh_token) {
            throw new Error('No refresh token available');
        }

        console.log(`[iFlow OAuth] Refreshing token...`);

        // Build Basic Auth header
        const basicAuth = Buffer.from(`${IFLOW_CLIENT_ID}:${IFLOW_CLIENT_SECRET}`).toString('base64');

        const params = new URLSearchParams({
            grant_type: 'refresh_token',
            refresh_token: this.credentials.refresh_token,
            client_id: IFLOW_CLIENT_ID,
            client_secret: IFLOW_CLIENT_SECRET
        });

        const response = await axios.post(IFLOW_TOKEN_URL, params, {
            headers: {
                'Content-Type': 'application/x-www-form-urlencoded',
                'Accept': 'application/json',
                'Authorization': `Basic ${basicAuth}`
            }
        });

        if (response.status !== 200) {
            throw new Error(`Token refresh failed: ${response.status} - ${response.data}`);
        }

        const data = response.data;
        const expiresAt = new Date(Date.now() + (data.expires_in || 3600) * 1000).toISOString();

        this.credentials.access_token = data.access_token;
        
        if (data.refresh_token) {
            this.credentials.refresh_token = data.refresh_token;
        }
        
        if (data.token_type) {
            this.credentials.token_type = data.token_type;
        }
        
        if (data.scope) {
            this.credentials.scope = data.scope;
        }
        
        this.credentials.expires_at = expiresAt;
        this.credentials.last_refresh = new Date().toISOString();

        // Fetch updated user info and API key
        await this.fetchUserInfo();

        // Save credentials
        await this.saveCredentials();

        console.log(`[iFlow OAuth] Token refresh successful`);
        
        return this.credentials.access_token;
    }

    /**
     * Load credentials from file
     */
    async loadCredentials() {
        try {
            if (fs.existsSync(this.credsPath)) {
                const content = fs.readFileSync(this.credsPath, 'utf8');
                this.credentials = JSON.parse(content);
                
                // Normalize credentials to support different formats
                // Format 1: oauth_creds.json from iFlow CLI (apiKey, expiry_date)
                // Format 2: auth.json from our OAuth flow (api_key, expires_at)
                if (this.credentials.apiKey && !this.credentials.api_key) {
                    this.credentials.api_key = this.credentials.apiKey;
                }
                
                if (this.credentials.expiry_date && !this.credentials.expires_at) {
                    this.credentials.expires_at = new Date(this.credentials.expiry_date).toISOString();
                }
                
                console.log(`[iFlow OAuth] Credentials loaded from: ${this.credsPath}`);
                return this.credentials;
            } else {
                console.log(`[iFlow OAuth] Credentials file not found: ${this.credsPath}`);
                return null;
            }
        } catch (error) {
            console.error(`[iFlow OAuth] Failed to load credentials: ${error.message}`);
            return null;
        }
    }

    /**
     * Save credentials to file
     */
    async saveCredentials() {
        try {
            const dir = path.dirname(this.credsPath);
            if (!fs.existsSync(dir)) {
                fs.mkdirSync(dir, { recursive: true });
            }
            
            fs.writeFileSync(this.credsPath, JSON.stringify(this.credentials, null, 2));
            console.log(`[iFlow OAuth] Credentials saved to: ${this.credsPath}`);
        } catch (error) {
            console.error(`[iFlow OAuth] Failed to save credentials: ${error.message}`);
            throw error;
        }
    }

    /**
     * Check if token is expired
     */
    isTokenExpired() {
        if (!this.credentials || !this.credentials.expires_at) {
            return true;
        }
        
        const expiresAt = new Date(this.credentials.expires_at);
        const now = new Date();
        const fiveMinutesBefore = new Date(expiresAt.getTime() - 5 * 60 * 1000);
        
        return now > fiveMinutesBefore;
    }

    /**
     * Get valid access token (refresh if needed)
     */
    async getAccessToken() {
        if (!this.credentials) {
            await this.loadCredentials();
        }
        
        if (!this.credentials) {
            throw new Error('No credentials available. Please run OAuth flow first.');
        }
        
        if (this.isTokenExpired()) {
            await this.refreshToken();
        }
        
        return this.credentials.access_token;
    }

    /**
     * Get API key
     */
    async getApiKey() {
        if (!this.credentials) {
            await this.loadCredentials();
        }
        
        // Check for normalized api_key (supports both apiKey and api_key)
        const apiKey = this.credentials?.api_key;
        if (!apiKey) {
            throw new Error('No API key available. Please run OAuth flow first.');
        }
        
        return apiKey;
    }

    /**
     * Emit event
     */
    emit(event, data) {
        if (this.eventEmitter) {
            this.eventEmitter.emit(IFlowOAuth2Event[event], data);
        }
    }

    /**
     * Success page HTML
     */
    getSuccessPage() {
        return `<!DOCTYPE html>
<html>
<head>
    <title>Authentication Successful</title>
    <style>
        body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
            display: flex;
            justify-content: center;
            align-items: center;
            height: 100vh;
            margin: 0;
            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
        }
        .container {
            text-align: center;
            background: white;
            padding: 40px 60px;
            border-radius: 16px;
            box-shadow: 0 10px 40px rgba(0,0,0,0.2);
        }
        .checkmark {
            width: 80px;
            height: 80px;
            margin: 0 auto 20px;
            background: #10b981;
            border-radius: 50%;
            display: flex;
            align-items: center;
            justify-content: center;
        }
        .checkmark svg { width: 40px; height: 40px; fill: white; }
        h1 { color: #1f2937; margin-bottom: 10px; }
        p { color: #6b7280; }
    </style>
</head>
<body>
    <div class="container">
        <div class="checkmark">
            <svg viewBox="0 0 24 24"><path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z"/></svg>
        </div>
        <h1>Authentication Successful!</h1>
        <p>You can close this window and return to the application.</p>
    </div>
</body>
</html>`;
    }

    /**
     * Error page HTML
     */
    getErrorPage() {
        return `<!DOCTYPE html>
<html>
<head>
    <title>Authentication Failed</title>
    <style>
        body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
            display: flex;
            justify-content: center;
            align-items: center;
            height: 100vh;
            margin: 0;
            background: linear-gradient(135deg, #ef4444 0%, #dc2626 100%);
        }
        .container {
            text-align: center;
            background: white;
            padding: 40px 60px;
            border-radius: 16px;
            box-shadow: 0 10px 40px rgba(0,0,0,0.2);
        }
        .error-icon {
            width: 80px;
            height: 80px;
            margin: 0 auto 20px;
            background: #ef4444;
            border-radius: 50%;
            display: flex;
            align-items: center;
            justify-content: center;
        }
        .error-icon svg { width: 40px; height: 40px; fill: white; }
        h1 { color: #1f2937; margin-bottom: 10px; }
        p { color: #6b7280; }
    </style>
</head>
<body>
    <div class="container">
        <div class="error-icon">
            <svg viewBox="0 0 24 24"><path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg>
        </div>
        <h1>Authentication Failed</h1>
        <p>Please close this window and try again.</p>
    </div>
</body>
</html>`;
    }
}
