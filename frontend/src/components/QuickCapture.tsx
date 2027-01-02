import { cloud } from "../api";
import { Lightbulb, Bookmark, FileUp, Image } from "lucide-react";
export const captureModes = ["灵感笔记", "网页收藏", "资料上传", "图片摘录"];
export function QuickCapture({ choose }: { choose: (mode: string) => void }) {
  return (
    <div className="collect">
      {[Lightbulb, Bookmark, FileUp, Image].map((Icon, i) => (
        <button
          key={i}
          type="button"
          disabled={i >= 2 && !cloud}
          title={i >= 2 && !cloud ? "附件仅云端可用" : undefined}
          onClick={() => choose(captureModes[i])}
        >
          <Icon />
          {captureModes[i]}
        </button>
      ))}
    </div>
  );
}
