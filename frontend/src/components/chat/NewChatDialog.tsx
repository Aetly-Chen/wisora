import React, { useMemo, useState } from 'react';
import { Check, Search } from 'lucide-react';
import type { Friend } from '@/types/chat';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Avatar } from '@/components/Avatar';
import { peerAvatarClass } from '@/lib/chat-utils';

/**
 * 新建聊天：单聊与群聊合一（对齐 Studio 冷白+钢蓝+石墨炭风格）。
 */

interface NewChatDialogProps {
  open: boolean; // 是否展示弹窗
  friends: Friend[]; // 可选联系人；搜索与群聊选人都基于它
  onClose: () => void; // 关闭回调；关闭时重置搜索词与已选
  onStartDirect: (friendId: string) => void; // 单聊页签点某人：建会话并关闭
  onStartGroup: (payload: { title: string; memberIds: string[] }) => void; // 群聊页签创建：提交群名与成员
}

export const NewChatDialog: React.FC<NewChatDialogProps> = ({
  open,
  friends,
  onClose,
  onStartDirect,
  onStartGroup,
}) => {
  const [keyword, setKeyword] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [groupTitle, setGroupTitle] = useState('');

  const matched = useMemo(() => {
    const q = keyword.trim().toLowerCase();
    if (!q) return friends;
    return friends.filter(
      (f) => f.name.toLowerCase().includes(q) || f.handle.toLowerCase().includes(q),
    );
  }, [friends, keyword]);

  const reset = () => {
    setKeyword('');
    setSelected([]);
    setGroupTitle('');
  };

  const close = () => {
    reset();
    onClose();
  };

  const toggle = (id: string) =>
    setSelected((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );

  return (
    <Dialog open={open} onOpenChange={(v) => !v && close()}>
      <DialogContent className="max-w-md gap-0 rounded-[10px] border-[#e7ecf2] bg-white p-0">
        <DialogHeader className="px-5 pt-4">
          <DialogTitle className="text-[13.5px] font-semibold text-[#1a1f26]">
            新建聊天
          </DialogTitle>
          <DialogDescription className="text-[11.5px] text-[#4a5462]">
            选择联系人开始单聊，或勾选多人创建群聊。
          </DialogDescription>
        </DialogHeader>

        <Tabs defaultValue="direct" className="px-5 pt-3.5">
          <TabsList className="grid h-8 w-full grid-cols-2 rounded-lg bg-black/[0.045] p-[3px]">
            <TabsTrigger
              value="direct"
              className="h-full rounded-md text-[12px] text-[#4a5462] data-[state=active]:bg-white data-[state=active]:text-[#1a1f26] data-[state=active]:shadow-sm"
            >
              单聊
            </TabsTrigger>
            <TabsTrigger
              value="group"
              className="h-full rounded-md text-[12px] text-[#4a5462] data-[state=active]:bg-white data-[state=active]:text-[#1a1f26] data-[state=active]:shadow-sm"
            >
              群聊
            </TabsTrigger>
          </TabsList>

          {/* 搜索在两种模式下共用 */}
          <div className="relative mt-3">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8892a0]"
              aria-hidden="true"
            />
            <input
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="搜索姓名或 @账号"
              aria-label="搜索联系人"
              className="h-8 w-full rounded-md border border-[#e7ecf2] bg-white pl-8 pr-3 text-[12px] text-[#1a1f26] placeholder:text-[#8892a0] focus:border-[#3d6ea8] focus:outline-none"
            />
          </div>

          <TabsContent value="direct" className="mt-2">
            <div className="max-h-[46vh] divide-y divide-[#f0f4f8] overflow-y-auto overscroll-contain">
              {matched.length === 0 ? (
                <p className="py-8 text-center text-[12px] text-[#8892a0]">
                  没有匹配的联系人
                </p>
              ) : (
                matched.map((friend) => (
                  <button
                    key={friend.id}
                    type="button"
                    onClick={() => {
                      onStartDirect(friend.id);
                      close();
                    }}
                    className="flex w-full items-center gap-2.5 rounded-md px-2 py-2 text-left transition-colors hover:bg-[#f5f8fb] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#3d6ea8]"
                  >
                    <Avatar
                      id={friend.id}
                      name={friend.name}
                      size="sm"
                      presence={friend.presence}
                      fill={peerAvatarClass(friend.id)}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[12.5px] font-medium text-[#1a1f26]">
                        {friend.name}
                      </span>
                      <span className="block truncate font-mono text-[10.5px] text-[#8892a0]">
                        @{friend.handle}
                      </span>
                    </span>
                  </button>
                ))
              )}
            </div>
          </TabsContent>

          <TabsContent value="group" className="mt-2 space-y-3">
            <div>
              <label
                htmlFor="group-title"
                className="mb-1 block text-[11.5px] font-medium text-[#4a5462]"
              >
                群聊名称
              </label>
              <input
                id="group-title"
                value={groupTitle}
                onChange={(e) => setGroupTitle(e.target.value)}
                placeholder="例如：Wisora 前端组"
                className="h-8 w-full rounded-md border border-[#e7ecf2] bg-white px-2.5 text-[12px] text-[#1a1f26] placeholder:text-[#8892a0] focus:border-[#3d6ea8] focus:outline-none"
              />
            </div>

            <div>
              <p className="mb-1 text-[11.5px] font-medium text-[#4a5462]">
                选择成员
                {selected.length > 0 && (
                  <span className="ml-1.5 font-mono text-[10.5px] font-normal text-[#8892a0]">
                    已选 {selected.length} 人
                  </span>
                )}
              </p>
              <div className="max-h-[32vh] divide-y divide-[#f0f4f8] overflow-y-auto overscroll-contain rounded-[8px] border border-[#e7ecf2]">
                {matched.length === 0 ? (
                  <p className="py-6 text-center text-[12px] text-[#8892a0]">
                    没有匹配的联系人
                  </p>
                ) : (
                  matched.map((friend) => {
                    const checked = selected.includes(friend.id);
                    return (
                      <button
                        key={friend.id}
                        type="button"
                        onClick={() => toggle(friend.id)}
                        aria-pressed={checked}
                        className={`flex w-full items-center gap-2.5 px-2.5 py-2 text-left transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#3d6ea8] ${
                          checked ? 'bg-[#e9f1fb]/70' : 'hover:bg-[#f5f8fb]'
                        }`}
                      >
                        <Avatar
                          id={friend.id}
                          name={friend.name}
                          size="sm"
                          presence={friend.presence}
                          fill={peerAvatarClass(friend.id)}
                        />
                        <span className="min-w-0 flex-1 truncate text-[12.5px] font-medium text-[#1a1f26]">
                          {friend.name}
                        </span>
                        <span
                          className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                            checked
                              ? 'border-[#3d6ea8] bg-[#3d6ea8] text-white'
                              : 'border-[#e7ecf2]'
                          }`}
                        >
                          {checked && <Check className="h-3 w-3" aria-hidden="true" />}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            <Button
              size="sm"
              className="h-8 w-full rounded-[7px] bg-[#2b2622] text-[12px] font-medium text-white hover:bg-[#2b2622]/90"
              disabled={selected.length === 0}
              onClick={() => {
                onStartGroup({ title: groupTitle, memberIds: selected });
                close();
              }}
            >
              创建群聊{selected.length > 0 ? `（${selected.length + 1} 人）` : ''}
            </Button>
          </TabsContent>
        </Tabs>

        <div className="px-5 pb-4 pt-2" />
      </DialogContent>
    </Dialog>
  );
};
