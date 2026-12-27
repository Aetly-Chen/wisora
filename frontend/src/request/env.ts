/**
 * 统一解析前端请求的 API 与 Socket.IO 基础地址。
 *
 * 为什么单独抽出来并带默认兜底：
 * 1. 仓库的 .gitignore 忽略了 .env.*，在云端 Remote 环境拉取代码直接构建时，
 *    可能不存在 .env.production 文件，此时生产构建自动回退到同域 '/api'。
 * 2. Socket.IO 的连接路径不能直接拼接带 '/api' 的 BASE，否则会被当成
 *    '/api/chat' 命名空间而不是服务端注册的 '/chat' 命名空间。
 */

const RAW_BASE = (import.meta.env.VITE_BASE_API ?? '').trim();

/** 去掉末尾多余斜杠，保证拼路径时格式稳定 */
function stripTrailingSlash(url: string): string {
  return url.replace(/\/+$/, '');
}

/**
 * HTTP REST / SSE 接口基础地址：
 * - 有配置 VITE_BASE_API 时优先使用
 * - 生产环境未配置时默认 '/api'（单服务同域部署）
 * - 开发环境未配置时默认 'http://localhost:3000/api'
 */
export function getApiBaseUrl(): string {
  if (RAW_BASE) {
    return stripTrailingSlash(RAW_BASE);
  }
  return import.meta.env.PROD ? '/api' : 'http://localhost:3000/api';
}

/**
 * Socket.IO 服务端 Origin：
 * - 若 API 地址为完整 URL（如 http://localhost:3000/api），只取 origin，
 *   避免把路径前缀 '/api' 误传为 Socket.IO 命名空间。
 * - 若为相对路径（如 '/api'），返回空字符串以直连当前页面同源。
 */
export function getSocketBaseUrl(): string {
  const apiBase = getApiBaseUrl();
  if (!apiBase) return '';

  try {
    return new URL(apiBase).origin;
  } catch {
    return '';
  }
}
