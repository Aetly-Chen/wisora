import axios, { type AxiosInstance } from 'axios'
import { REQUEST_TIMEOUT } from './constant'
import { getApiBaseUrl } from './env'
import type { RequestConfig } from './types'

/**
 * Wisora 统一请求实例
 *
 * 这里解决两个问题：
 *
 * 1. 支持：
 *    request(config)
 *
 * 2. 支持：
 *    request.get()
 *    request.post()
 *    request.put()
 *    request.patch()
 *    request.delete()
 *
 * 同时由于响应拦截器最终返回的是 raw.data，
 * 所以业务层：
 *
 * request.post<LoginResult>()
 *
 * 最终类型为：
 *
 * Promise<LoginResult>
 */
interface RequestInstance
  extends Omit<
    AxiosInstance,
    'get' | 'post' | 'put' | 'patch' | 'delete'
  > {
  /**
   * 支持：
   *
   * request(config)
   *
   * 主要用于：
   * - retry
   * - refresh 后重新请求
   */
  <T = unknown>(
    config: RequestConfig,
  ): Promise<T>

  /** GET：返回解包后的 data（拦截器已剥掉信封） */
  get<T = unknown>(
    url: string,
    config?: RequestConfig,
  ): Promise<T>

  /** POST：返回解包后的 data；创建类接口后端默认 201 */
  post<
    T = unknown,
    D = unknown,
  >(
    url: string,
    data?: D,
    config?: RequestConfig<D>,
  ): Promise<T>

  /** PUT：整份替换语义，返回解包后的 data */
  put<
    T = unknown,
    D = unknown,
  >(
    url: string,
    data?: D,
    config?: RequestConfig<D>,
  ): Promise<T>

  /** PATCH：局部更新语义，自动保存就走它 */
  patch<
    T = unknown,
    D = unknown,
  >(
    url: string,
    data?: D,
    config?: RequestConfig<D>,
  ): Promise<T>

  /** DELETE：返回解包后的 data */
  delete<T = unknown>(
    url: string,
    config?: RequestConfig,
  ): Promise<T>
}

/**
 * 创建 Axios 实例
 *
 * 注意：
 * 这里只负责创建实例。
 *
 * 不在这里挂载拦截器，
 * 避免 index.ts 和 interceptor.ts 产生循环依赖。
 */
const request = axios.create({
  baseURL: getApiBaseUrl(),
  timeout: REQUEST_TIMEOUT,
}) as RequestInstance

export default request

export type { RequestConfig }