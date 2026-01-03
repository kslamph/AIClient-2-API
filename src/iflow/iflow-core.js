import * as path from 'path';
import * as os from 'os';
import axios from 'axios';
import { IFlowOAuth2 } from './iflow-oauth.js';
import { getServiceAdapter } from '../adapter.js';

const IFLOW_API_BASE_URL = 'https://apis.iflow.cn/v1';

/**
 * Expand tilde (~) in file path
 * @param {string} filePath - The file path that may contain ~
 * @returns {string} The expanded path
 */
function expandTilde(filePath) {
    if (filePath && filePath.startsWith('~')) {
        return path.join(os.homedir(), filePath.slice(1));
    }
    return filePath;
}

/**
 * iFlow API Service
 * Handles API calls to iFlow using OAuth authentication
 */
export class IFlowApiService {
    constructor(config) {
        this.config = config;
        this.oauth = new IFlowOAuth2({
            credsPath: expandTilde(config.OPENAI_IFLOW_OAUTH_CREDS_FILE_PATH || config.IFLOW_OAUTH_CREDS_FILE_PATH),
            callbackPort: 11451
        });
        this.apiKey = null;
        this.accessToken = null;
        this.isInitialized = false;
    }

    /**
     * Initialize the service
     */
    async initialize() {
        try {
            console.log('[iFlow] Initializing iFlow API Service...');
            
            // Load credentials
            await this.oauth.loadCredentials();
            
            // Get API key
            this.apiKey = await this.oauth.getApiKey();
            this.accessToken = await this.oauth.getAccessToken();
            
            this.isInitialized = true;
            console.log('[iFlow] Initialization complete.');
            console.log(`[iFlow] User-Agent: iFlow/1.0.0`);
            
        } catch (error) {
            console.error('[iFlow] Initialization failed:', error.message);
            throw error;
        }
    }

    /**
     * Generate content
     */
    async generateContent(model, request) {
        if (!this.isInitialized) {
            await this.initialize();
        }

        // iFlow API uses apiKey for authorization
        this.apiKey = await this.oauth.getApiKey();

        try {
            const response = await axios.post(
                `${IFLOW_API_BASE_URL}/chat/completions`,
                {
                    model: model,
                    messages: request.messages,
                    temperature: request.temperature || 0.7,
                    top_p: request.top_p || 1,
                    max_tokens: request.max_tokens || 2048,
                    stream: request.stream || false
                },
                {
                    headers: {
                        'Authorization': `Bearer ${this.apiKey}`,
                        'Content-Type': 'application/json'
                    },
                    responseType: request.stream ? 'stream' : 'json'
                }
            );

            return response.data;
        } catch (error) {
            console.error('[iFlow] API request failed:', error.message);
            throw error;
        }
    }

    /**
     * List available models
     */
    async listModels() {
        if (!this.isInitialized) {
            await this.initialize();
        }

        this.accessToken = await this.oauth.getAccessToken();

        try {
            const response = await axios.get(
                `${IFLOW_API_BASE_URL}/models`,
                {
                    headers: {
                        'Authorization': `Bearer ${this.accessToken}`
                    }
                }
            );

            return response.data;
        } catch (error) {
            console.error('[iFlow] Failed to list models:', error.message);
            throw error;
        }
    }

    /**
     * Estimate input tokens
     */
    estimateInputTokens(request) {
        // Simple estimation: ~4 characters per token
        const content = JSON.stringify(request.messages);
        return Math.ceil(content.length / 4);
    }

    /**
     * Get OAuth instance
     */
    getOAuth() {
        return this.oauth;
    }
}

/**
 * Create iFlow API service instance
 */
export async function createIFlowApiService(config) {
    const service = new IFlowApiService(config);
    await service.initialize();
    return service;
}