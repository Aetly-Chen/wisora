import request from "./index";
import type { RequestConfig } from "./types";

/** 单个附件体积上限（20 MB，与后端 StorageService.maxSize 默认值对齐） */
export const ATTACHMENT_MAX_BYTES = 20 * 1024 * 1024;

/** 附件元数据（upload / list 返回） */
export interface AttachmentItem {
  id: string;
  noteId: string | null;
  filename: string;
  relativePath: string | null;
  mimeType: string;
  size: number;
  createdAt: string;
}

/** 上传附件的可选参数 */
export interface UploadAttachmentOptions {
  /** 关联的笔记 id；不传则作为独立附件保存 */
  noteId?: string;
  /** 文件夹上传时的相对路径（如 "docs/sub/a.md"） */
  relativePath?: string;
  /** 上传进度回调（0~100） */
  onProgress?: (percent: number) => void;
  /** 透传给请求层的附加配置 */
  config?: RequestConfig<FormData>;
}

/** 删除附件返回值 */
export interface DeleteAttachmentResult {
  deletedId: string;
}

/**
 * 上传附件（支持关联到指定笔记）
 * POST /attachments/upload（multipart/form-data，字段名 file）
 */
export function uploadAttachment(
  file: File,
  options: UploadAttachmentOptions = {},
): Promise<AttachmentItem> {
  if (file.size === 0) {
    return Promise.reject(new Error("文件为空，无法上传"));
  }
  if (file.size > ATTACHMENT_MAX_BYTES) {
    return Promise.reject(
      new Error(
        `单个文件不能超过 ${Math.round(ATTACHMENT_MAX_BYTES / 1024 / 1024)} MB`,
      ),
    );
  }

  const form = new FormData();
  form.append("file", file);

  const trimmedNoteId = options.noteId?.trim();
  if (trimmedNoteId) {
    form.append("noteId", trimmedNoteId);
  }

    const trimmedRelativePath = options.relativePath?.trim();
  if (trimmedRelativePath) {
    form.append("relativePath", trimmedRelativePath);
  }

  return request.post<AttachmentItem, FormData>("/attachments/upload", form, {
    loading: false,
    // 不手动设置 Content-Type，交给浏览器自动生成 multipart/form-data boundary
    onUploadProgress: (e) => {
      if (!options.onProgress) return;
      const total = e.total ?? file.size;
      if (!total) return;
      options.onProgress(Math.min(100, Math.round((e.loaded / total) * 100)));
    },
    ...options.config,
  });
}

/**
 * 获取附件列表（不传 noteId 时返回当前用户全部可用附件）
 * GET /attachments/list?noteId=xxx
 */
export function listAttachments(
  noteId?: string,
  config?: RequestConfig,
): Promise<AttachmentItem[]> {
  const trimmedNoteId = noteId?.trim();
  return request.get<AttachmentItem[]>("/attachments/list", {
    loading: false,
    ...(trimmedNoteId ? { params: { noteId: trimmedNoteId } } : {}),
    ...config,
  });
}

/**
 * 获取附件二进制流（预览与下载共用）
 * GET /attachments/:id/content
 *
 * 注意：该接口需要 Authorization 请求头，不能直接把 URL 塞给 <img src> 或 <a href>；
 * 统一通过 request 拉取 Blob 后再转成 URL.createObjectURL(blob) 使用。
 */
export function fetchAttachmentBlob(
  id: string,
  download = false,
  config?: RequestConfig,
): Promise<Blob> {
  return request.get<Blob>(`/attachments/${encodeURIComponent(id)}/content`, {
    loading: false,
    responseType: "blob",
    // 后端此接口加了 @SkipResponse()，直接返回二进制流而非 { code, msg, data } 信封
    ignoreResultCode: true,
    ...(download ? { params: { download: "1" } } : {}),
    ...config,
  });
}

/**
 * 触发浏览器下载指定附件（携带鉴权头拉取 Blob 后触发保存）
 */
export async function downloadAttachment(
  id: string,
  filename: string,
  config?: RequestConfig,
): Promise<void> {
  const blob = await fetchAttachmentBlob(id, true, config);
  const url = URL.createObjectURL(blob);
  try {
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * 永久删除附件（删除数据库记录及磁盘文件）
 * DELETE /attachments/delete/:id
 */
export function deleteAttachment(
  id: string,
  config?: RequestConfig,
): Promise<DeleteAttachmentResult> {
  return request.delete<DeleteAttachmentResult>(
    `/attachments/delete/${encodeURIComponent(id)}`,
    {
      loading: false,
      ...config,
    },
  );
}
