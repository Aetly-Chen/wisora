import type { FileNode } from "../components/FileExplorer";
import type { TreeNode } from "../components/KnowledgeTree";
import type { AttachmentItem } from "../../../request/attachmentsApi";

export interface PickedFileEntry {
  file: File;
  /** 相对路径，例如 "documents/rust-lifetimes.md" 或 "inbox.md" */
  relativePath: string;
}

/* 轻量声明 WebKit Entry 类型，避免部分 TS 环境缺少 FileSystemEntry 定义 */
interface EntryLike {
  isFile: boolean;
  isDirectory: boolean;
  name: string;
  fullPath: string;
  file?: (
    success: (file: File) => void,
    error?: (err: unknown) => void,
  ) => void;
  createReader?: () => {
    readEntries: (
      success: (entries: EntryLike[]) => void,
      error?: (err: unknown) => void,
    ) => void;
  };
}

/** 格式化文件大小 */
export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes}B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)}K`;
  return `${(bytes / (1024 * 1024)).toFixed(1)}M`;
}
/** 根据 MIME 与文件名推断前端渲染用的 kind */
export function inferKindByMeta(mimeType: string, filename: string): string {
  const mime = mimeType.toLowerCase();
  const name = filename.toLowerCase();

  if (mime === "text/markdown" || name.endsWith(".md")) return "markdown";
  if (mime === "application/pdf" || name.endsWith(".pdf")) return "pdf";
  if (mime.startsWith("image/") || /\.(png|jpe?g|gif|webp)$/.test(name))
    return "image";
  if (mime.startsWith("text/") || name.endsWith(".txt")) return "text";
  return "file";
}

/**
 * 推断文件 kind：优先看浏览器 MIME（file.type），为空时用扩展名兜底。
 * （部分系统下 .md 文件的 file.type 会是空字符串 ""）
 */
export function inferFileKind(file: File): string {
  return inferKindByMeta(file.type, file.name);
}

/** 将后端返回的扁平附件列表，按 relativePath 重建为 FileNode[] 树 */
export function buildFileTreeFromAttachments(
  items: AttachmentItem[],
): FileNode[] {
  const root: FileNode[] = [];

  for (const item of items) {
    const path = item.relativePath?.trim() || item.filename;
    const parts = path.split("/").filter(Boolean);
    if (parts.length === 0) continue;

    let currentLevel = root;
    let accumulatedPath = "";

    // 1. 逐层创建或复用文件夹节点
    for (let i = 0; i < parts.length - 1; i++) {
      const dirName = parts[i];
      accumulatedPath = accumulatedPath
        ? `${accumulatedPath}/${dirName}`
        : dirName;
      const dirId = `dir:${accumulatedPath}`;

      let dirNode = currentLevel.find(
        (n) => n.type === "directory" && n.id === dirId,
      );

      if (!dirNode) {
        dirNode = {
          id: dirId,
          name: dirName,
          type: "directory",
          children: [],
        };
        currentLevel.push(dirNode);
      }

      const nextChildren = dirNode.children ?? [];
      dirNode.children = nextChildren;
      currentLevel = nextChildren;
    }

    // 2. 插入文件叶子节点
    const fileName = parts[parts.length - 1];
    currentLevel.push({
      id: item.id,
      name: fileName,
      type: "file",
      mimeType: item.mimeType,
      size: formatFileSize(item.size),
      kind: inferKindByMeta(item.mimeType, fileName),
    });
  }

  // 可选：同级目录下「文件夹排前面，文件排后面」
  const sortNodes = (nodes: FileNode[]) => {
    nodes.sort((a, b) => {
      if (a.type !== b.type) return a.type === "directory" ? -1 : 1;
      return a.name.localeCompare(b.name, "zh-CN");
    });
    for (const node of nodes) {
      if (node.children) sortNodes(node.children);
    }
  };
  sortNodes(root);

  return root;
}

/** 递归读取单个 Entry（文件或文件夹） */
async function readEntryRecursively(
  entry: EntryLike,
): Promise<PickedFileEntry[]> {
  if (entry.isFile && entry.file) {
    const file = await new Promise<File>((resolve, reject) => {
      entry.file!(resolve, reject);
    });
    // entry.fullPath 开头带 "/"，去掉前导斜杠得到相对路径
    const relativePath = entry.fullPath.replace(/^\/+/, "") || file.name;
    return [{ file, relativePath }];
  }

  if (entry.isDirectory && entry.createReader) {
    const reader = entry.createReader();
    const allChildren: EntryLike[] = [];

    // 浏览器 readEntries 每次最多返回约 100 条，必须循环读到返回空数组为止
    while (true) {
      const batch = await new Promise<EntryLike[]>((resolve, reject) => {
        reader.readEntries(resolve, reject);
      });
      if (batch.length === 0) break;
      allChildren.push(...batch);
    }

    const nested = await Promise.all(allChildren.map(readEntryRecursively));
    return nested.flat();
  }

  return [];
}

/**
 * 从拖拽事件（onDrop）的 DataTransfer 提取所有文件（支持多层文件夹）。
 */
export async function extractDroppedEntries(
  dataTransfer: DataTransfer,
): Promise<PickedFileEntry[]> {
  const items = Array.from(dataTransfer.items ?? []);
  const entries: EntryLike[] = [];

  for (const item of items) {
    if (item.kind !== "file") continue;
    const entry = (
      item as DataTransferItem & { webkitGetAsEntry?: () => EntryLike | null }
    ).webkitGetAsEntry?.();
    if (entry) entries.push(entry);
  }

  if (entries.length > 0) {
    const nested = await Promise.all(entries.map(readEntryRecursively));
    return nested.flat();
  }

  // 兜底：极少数不支持 webkitGetAsEntry 的环境退回 files
  return Array.from(dataTransfer.files).map((file) => ({
    file,
    relativePath: file.webkitRelativePath || file.name,
  }));
}

/**
 * 从 <input type="file"> 提取文件列表（兼容普通多选 & webkitdirectory 选文件夹）。
 */
export function extractInputFiles(
  fileList: FileList | null,
): PickedFileEntry[] {
  if (!fileList) return [];
  return Array.from(fileList).map((file) => ({
    file,
    relativePath: file.webkitRelativePath || file.name,
  }));
}

/**
 * 将解析出的文件列表合并到现有的 FileNode[] 树中：
 * - 文件夹 id 用 "dir:<完整相对路径>"，同名目录自动合并而不重复创建
 * - 文件 id 暂用 crypto.randomUUID()，后续上传落库后替换成后端返回的 cuid
 */
export function mergeEntriesIntoTree(
  prevTree: FileNode[],
  entries: PickedFileEntry[],
): FileNode[] {
  // 深拷贝一层结构，避免直接修改原 state
  const cloneNodes = (nodes: FileNode[]): FileNode[] =>
    nodes.map((n) => ({
      ...n,
      children: n.children ? cloneNodes(n.children) : undefined,
    }));

  const root = cloneNodes(prevTree);

  for (const { file, relativePath } of entries) {
    const parts = relativePath.split("/").filter(Boolean);
    if (parts.length === 0) continue;

    let currentLevel = root;
    let accumulatedPath = "";

    // 1. 逐层创建或复用文件夹节点
    for (let i = 0; i < parts.length - 1; i++) {
      const dirName = parts[i];
      accumulatedPath = accumulatedPath
        ? `${accumulatedPath}/${dirName}`
        : dirName;
      const dirId = `dir:${accumulatedPath}`;

      let dirNode = currentLevel.find(
        (n) => n.type === "directory" && (n.id === dirId || n.name === dirName),
      );

      if (!dirNode) {
        dirNode = {
          id: dirId,
          name: dirName,
          type: "directory",
          children: [],
        };
        currentLevel.push(dirNode);
      } else if (!dirNode.children) {
        dirNode.children = [];
      }

      currentLevel = dirNode.children as FileNode[];
    }

    // 2. 插入或更新叶子文件节点
    const fileName = parts[parts.length - 1];
    const fileNode: FileNode = {
      id: crypto.randomUUID(),
      name: fileName,
      type: "file",
      mimeType: file.type || undefined,
      size: formatFileSize(file.size),
      kind: inferFileKind(file),
      file,
    };

    const existingIdx = currentLevel.findIndex(
      (n) => n.type === "file" && n.name === fileName,
    );
    if (existingIdx >= 0) {
      // 同目录下同名文件直接覆盖，保留原 id
      currentLevel[existingIdx] = {
        ...fileNode,
        id: currentLevel[existingIdx].id,
      };
    } else {
      currentLevel.push(fileNode);
    }
  }

  return root;
}

/** 判断文件是否可作为笔记导入（Markdown 或纯文本） */
export function isNoteImportableFile(file: File): boolean {
  const mime = file.type.toLowerCase();
  const name = file.name.toLowerCase();
  return (
    mime === "text/markdown" ||
    mime === "text/plain" ||
    name.endsWith(".md") ||
    name.endsWith(".markdown") ||
    name.endsWith(".txt")
  );
}

/** 去掉扩展名得到笔记标题 */
function stripExtension(filename: string): string {
  const cleaned = filename.replace(/\.(md|markdown|txt)$/i, "").trim();
  return cleaned || "无标题";
}

/**
 * 将选入/拖入的文件合并进笔记列表（遵循两层结构：首层目录为父页面，内部文件为子页面；
 * 单文件则直接作为顶层笔记）。返回更新后的列表与需要展开的父节点 ID。
 */
export function mergeEntriesIntoNotes(
  prevNotes: TreeNode[],
  entries: PickedFileEntry[],
): { nextNotes: TreeNode[]; addedParentIds: string[]; importedCount: number } {
  const nextNotes = [...prevNotes];
  const addedParentIds = new Set<string>();
  const today = new Date().toISOString().slice(0, 10);
  let importedCount = 0;

  for (const { file, relativePath } of entries) {
    if (!isNoteImportableFile(file)) continue;

    const parts = relativePath.split("/").filter(Boolean);
    if (parts.length === 0) continue;

    let parentId: string | null = null;

    // 来自文件夹：取第一层目录作为父页面（最多支持两层）
    if (parts.length > 1) {
      const folderTitle = parts[0];
      let parentNode = nextNotes.find(
        (n) => n.parentId === null && n.title === folderTitle,
      );
      if (!parentNode) {
        parentNode = {
          id: `note-dir-${crypto.randomUUID()}`,
          title: folderTitle,
          parentId: null,
          updatedAt: today,
        };
        nextNotes.unshift(parentNode);
      }
      parentId = parentNode.id;
      addedParentIds.add(parentId);
    }

    const title = stripExtension(parts[parts.length - 1]);
    nextNotes.push({
      id: `note-${crypto.randomUUID()}`,
      title,
      parentId,
      updatedAt: today,
    });
    importedCount += 1;
  }

  return {
    nextNotes,
    addedParentIds: Array.from(addedParentIds),
    importedCount,
  };
}
