import React, { useEffect, useState } from 'react';
import { Loader2, Search, UserPlus } from 'lucide-react';
import type { Friend } from '@/types/chat';
import { useChatStore } from '@/stores/useChatStore';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Avatar } from '@/components/Avatar';
import { peerAvatarClass } from '@/lib/chat-utils';

/**
 * 添加好友（对齐 Studio 冷白+钢蓝+石墨炭风格）。
 *
 * 搜索是「按需触发」的：空关键词不发请求，避免一打开弹窗
 * 就把全部用户拉一遍。
 */

interface AddFriendDialogProps {
  open: boolean; // 是否展示弹窗
  onClose: () => void; // 关闭回调；关闭时清空关键词与搜索结果
}

export const AddFriendDialog: React.FC<AddFriendDialogProps> = ({ open, onClose }) => {
  const findUsers = useChatStore((s) => s.findUsers);
  const addFriend = useChatStore((s) => s.addFriend);

  const [keyword, setKeyword] = useState('');
  const [results, setResults] = useState<Friend[]>([]);
  const [searching, setSearching] = useState(false);
  const [addingId, setAddingId] = useState<string | null>(null);
  /** 已搜索过但没结果，用于区分「还没搜」和「搜了没有」 */
  const [searched, setSearched] = useState(false);

  // 关闭时清空，下次打开是干净状态
  useEffect(() => {
    if (!open) {
      setKeyword('');
      setResults([]);
      setSearched(false);
    }
  }, [open]);

  const runSearch = async () => {
    const q = keyword.trim();
    if (!q) return;

    setSearching(true);
    try {
      setResults(await findUsers(q));
      setSearched(true);
    } finally {
      setSearching(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-md gap-3 rounded-[10px] border-[#e7ecf2] bg-white p-0">
        <DialogHeader className="px-5 pt-4">
          <DialogTitle className="text-[13.5px] font-semibold text-[#1a1f26]">
            添加好友
          </DialogTitle>
          <DialogDescription className="text-[11.5px] text-[#4a5462]">
            按昵称、邮箱或账号前缀查找。
          </DialogDescription>
        </DialogHeader>

        <div className="px-5">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8892a0]"
                aria-hidden="true"
              />
              <input
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void runSearch();
                }}
                placeholder="输入昵称或邮箱"
                aria-label="搜索用户"
                className="h-8 w-full rounded-md border border-[#e7ecf2] bg-white pl-8 pr-3 text-[12px] text-[#1a1f26] placeholder:text-[#8892a0] focus:border-[#3d6ea8] focus:outline-none"
              />
            </div>
            <Button
              size="sm"
              className="h-8 rounded-[7px] bg-[#2b2622] px-3 text-[12px] font-medium text-white hover:bg-[#2b2622]/90"
              disabled={!keyword.trim() || searching}
              onClick={() => void runSearch()}
            >
              {searching ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : '搜索'}
            </Button>
          </div>
        </div>

        <div className="max-h-[42vh] divide-y divide-[#f0f4f8] overflow-y-auto overscroll-contain px-3 pb-3">
          {searching ? (
            <div className="space-y-1 pt-1">
              {[0, 1].map((i) => (
                <div key={i} className="flex items-center gap-2.5 px-2 py-2">
                  <div className="h-7 w-7 animate-pulse rounded-full bg-black/[0.06]" />
                  <div className="h-3 w-1/3 animate-pulse rounded bg-black/[0.06]" />
                </div>
              ))}
            </div>
          ) : results.length === 0 ? (
            <p className="py-8 text-center text-[12px] text-[#8892a0]">
              {searched ? '没有找到该用户' : '输入账号后点搜索'}
            </p>
          ) : (
            results.map((friend) => (
              <div
                key={friend.id}
                className="flex items-center gap-2.5 rounded-md px-2 py-2 hover:bg-[#f5f8fb]"
              >
                <Avatar
                  id={friend.id}
                  name={friend.name}
                  size="sm"
                  presence={friend.presence}
                  fill={peerAvatarClass(friend.id)}
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[12.5px] font-medium text-[#1a1f26]">
                    {friend.name}
                  </p>
                  <p className="truncate font-mono text-[10.5px] text-[#8892a0]">
                    @{friend.handle}
                    {friend.bio ? ` · ${friend.bio}` : ''}
                  </p>
                </div>
                {friend.isFriend ? (
                  <span className="shrink-0 font-mono text-[10.5px] text-[#8892a0]">
                    已是好友
                  </span>
                ) : (
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-7 shrink-0 rounded-[7px] border-[#e7ecf2] bg-white px-2.5 text-[11.5px] text-[#3d6ea8] hover:bg-[#e9f1fb] hover:text-[#3d6ea8]"
                    disabled={addingId === friend.id}
                    onClick={() => {
                      setAddingId(friend.id);
                      void addFriend(friend.id).finally(() => setAddingId(null));
                    }}
                  >
                    {addingId === friend.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <>
                        <UserPlus className="mr-1 h-3 w-3" aria-hidden="true" />
                        添加
                      </>
                    )}
                  </Button>
                )}
              </div>
            ))
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};
