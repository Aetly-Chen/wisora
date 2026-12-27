export class CreateNoteDto {
  title?: string;
  parentId?: string | null;
  content?: string;
}
export class UpdateNoteDto {
  title?: string;
  content?: string;
  pinned?: boolean;
  parentId?: string | null;
}
