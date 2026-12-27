import request from "./index";
import type { RequestConfig } from "./types";

/** 笔记关联附件摘要 */
export interface NoteAttachment {
  id: string;
  filename: string;
  mimeType: string;
  size: number;
}

/** 列表接口返回的笔记摘要（不含 content） */
export interface NoteSummary {
  id: string;
  title: string;
  parentId: string | null;
  pinned: boolean;
  updatedAt: string;
}

/** 单篇笔记完整详情（getById / create 返回） */
export interface NoteDetail {
  id: string;
  title: string;
  content: string;
  parentId: string | null;
  pinned: boolean;
  createdAt: string;
  updatedAt: string;
  attachments: NoteAttachment[];
}

/** 新建笔记参数（对应后端 CreateNoteDto） */
export interface CreateNoteParams {
  title?: string;
  parentId?: string | null;
  content?: string;
}

/** 局部更新笔记参数（对应后端 UpdateNoteDto） */
export interface UpdateNoteParams {
  title?: string;
  content?: string;
  pinned?: boolean;
  parentId?: string | null;
}

/** 删除笔记返回值 */
export interface DeleteNoteResult {
  deletedIds: string[];
}

/**
 * 获取笔记列表（支持关键词搜索 title / content）
 * GET /notes/list?keyword=xxx
 */
export function listNotes(
  keyword?: string,
  config?: RequestConfig,
): Promise<NoteSummary[]> {
  const trimmed = keyword?.trim();
  return request.get<NoteSummary[]>("/notes/list", {
    loading: false,
    ...(trimmed ? { params: { keyword: trimmed } } : {}),
    ...config,
  });
}

/**
 * 获取单篇笔记详情（含关联附件列表）
 * GET /notes/getById/:id
 */
export function getNoteById(
  id: string,
  config?: RequestConfig,
): Promise<NoteDetail> {
  return request.get<NoteDetail>(`/notes/getById/${encodeURIComponent(id)}`, {
    loading: false,
    ...config,
  });
}

/**
 * 新建笔记（顶层页面或二级子页面）
 * POST /notes/create
 */
export function createNote(
  data: CreateNoteParams = {},
  config?: RequestConfig<CreateNoteParams>,
): Promise<NoteDetail> {
  return request.post<NoteDetail, CreateNoteParams>("/notes/create", data, {
    loading: false,
    ...config,
  });
}

/**
 * 局部更新笔记（标题 / 正文 / 置顶 / 所属父页面）
 * PATCH /notes/update/:id
 */
export function updateNote(
  id: string,
  data: UpdateNoteParams,
  config?: RequestConfig<UpdateNoteParams>,
): Promise<NoteDetail> {
  return request.patch<NoteDetail, UpdateNoteParams>(
    `/notes/update/${encodeURIComponent(id)}`,
    data,
    {
      loading: false,
      ...config,
    },
  );
}

/**
 * 软删除笔记及其全部子页面
 * DELETE /notes/delete/:id
 */
export function deleteNote(
  id: string,
  config?: RequestConfig,
): Promise<DeleteNoteResult> {
  return request.delete<DeleteNoteResult>(`/notes/delete/${encodeURIComponent(id)}`, {
    loading: false,
    ...config,
  });
}