import axios from 'axios';

const ANTIGRAVITY_BASE_URL = 'https://daily-cloudcode-pa.sandbox.googleapis.com';
const API_VERSION = 'v1internal';
const USER_AGENT = 'antigravity/1.11.5 windows/amd64';

/**
 * Fetch available models from Antigravity API
 * @param {string} accessToken - OAuth access token
 * @returns {Promise<Array<string>>} List of model names
 */
export async function fetchAntigravityModels(accessToken) {
    try {
        const url = `${ANTIGRAVITY_BASE_URL}/${API_VERSION}:fetchAvailableModels`;
        
        const response = await axios.post(url, {}, {
            headers: {
                'Authorization': `Bearer ${accessToken}`,
                'Content-Type': 'application/json',
                'User-Agent': USER_AGENT
            },
            timeout: 10000 // 10 seconds timeout
        });

        if (response.status !== 200) {
            console.error(`[Antigravity] API returned status: ${response.status}`);
            return [];
        }

        const data = response.data;
        if (!data || !data.models) {
            console.error('[Antigravity] Invalid response format');
            return [];
        }

        const models = Object.keys(data.models)
            .map(modelId => {
                // Remove "models/" prefix if present
                return modelId.replace(/^models\//, '');
            })
            .filter(name => name.length > 0);

        console.log(`[Antigravity] Fetched ${models.length} models`);
        return models;
    } catch (error) {
        console.error('[Antigravity] Failed to fetch models:', error.message);
        return [];
    }
}