/**
 * 各提供商支持的模型列表
 * 用于前端UI选择不支持的模型
 * 注意：这些是默认值，系统启动时会尝试动态更新
 */

export const PROVIDER_MODELS = {
    'gemini-cli-oauth': [
        'gemini-2.5-flash',
        'gemini-2.5-flash-lite',
        'gemini-2.5-pro',
        'gemini-2.5-pro-preview-06-05',
        'gemini-2.5-flash-preview-09-2025',
        'gemini-3-pro-preview',
        'gemini-3-flash-preview'
    ],
    'gemini-antigravity': [
        'gemini-2.5-computer-use-preview-10-2025',
        'gemini-3-pro-image-preview',
        'gemini-3-pro-preview',
        'gemini-3-flash-preview',
        'gemini-2.5-flash',
        'claude-sonnet-4-5',
        'claude-sonnet-4-5-thinking',
        'claude-opus-4-5-thinking'
    ],
    'claude-custom': [],
    'claude-kiro-oauth': [
        'claude-opus-4-5',
        'claude-opus-4-5-20251101',
        'claude-haiku-4-5',
        'claude-sonnet-4-5',
        'claude-sonnet-4-5-20250929',
        'claude-sonnet-4-20250514',
        'claude-3-7-sonnet-20250219'
    ],
    'openai-custom': [],
    'openaiResponses-custom': [],
    'openai-qwen-oauth': [
        'qwen3-coder-plus',
        'qwen3-coder-flash'
    ],
    'openai-iflow-oauth': [
        'qwen3-coder-plus',
        'qwen3-max',
        'qwen3-vl-plus',
        'kimi-k2-0905',
        'kimi-k2',
        'glm-4.6',
        'deepseek-v3.2',
        'deepseek-r1'
    ],
};

/**
 * 获取指定提供商类型支持的模型列表
 * @param {string} providerType - 提供商类型
 * @returns {Array<string>} 模型列表
 */
export function getProviderModels(providerType) {
    return PROVIDER_MODELS[providerType] || [];
}

/**
 * 获取所有提供商的模型列表
 * @returns {Object} 所有提供商的模型映射
 */
export function getAllProviderModels() {
    return PROVIDER_MODELS;
}

/**
 * 动态更新提供商的模型列表
 * @param {string} providerType - 提供商类型
 * @param {Array<string>} models - 新的模型列表
 */
export function updateProviderModels(providerType, models) {
    if (PROVIDER_MODELS[providerType]) {
        PROVIDER_MODELS[providerType] = models;
        console.log(`[ProviderModels] Updated ${providerType} models: ${models.length} models`);
    }
}