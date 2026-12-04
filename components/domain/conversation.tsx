import { cx, money, relative } from "@/lib/ui/format";
import type { ThreadMessage } from "@/lib/ui/types";
import { Icon } from "@/components/ui/Icon";
import { MessageStatusBadge, SituationBadge } from "./trust";

const SENDER = {
  client: { label: "Client", icon: "user" as const },
  agent: { label: "Collect agent", icon: "bot" as const },
  freelancer: { label: "You", icon: "user" as const },
};

/** One chat bubble. Client on the left, agent / you on the right. */
export function MessageBubble({ m, clientName }: { m: ThreadMessage; clientName?: string }) {
  const fromClient = m.sender === "client";
  const meta = SENDER[m.sender] ?? SENDER.agent;
  const escalated = m.status === "escalated";
  const pending = m.status === "drafted";
  const rejected = m.status === "rejected";
  return (
    <div className={cx("flex gap-2.5 animate-fade-up", fromClient ? "justify-start" : "justify-end")}>
      {fromClient && (
        <span className="mt-6 grid place-items-center size-7 rounded-full bg-info-soft text-info shrink-0" aria-hidden="true">
          <Icon name={meta.icon} size={14} />
        </span>
      )}
      <div className={cx("max-w-[85%] sm:max-w-[75%] flex flex-col", fromClient ? "items-start" : "items-end")}>
        <div className={cx("flex items-center gap-2 mb-1 text-xs text-ink-3", !fromClient && "flex-row-reverse")}>
          <span className="font-medium text-ink-2">{fromClient ? clientName ?? meta.label : meta.label}</span>
          <span aria-hidden="true">·</span>
          <time dateTime={m.createdAt}>{relative(m.createdAt)}</time>
        </div>
        <div className={cx(
          "rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap border",
          fromClient && "bg-surface border-line rounded-tl-md",
          !fromClient && !escalated && !pending && !rejected && "bg-accent-soft border-transparent text-ink rounded-tr-md",
          pending && "bg-warn-soft border-dashed border-warn/40 rounded-tr-md",
          escalated && "bg-danger-soft border-danger-line rounded-tr-md",
          rejected && "bg-subtle border-line text-ink-3 line-through decoration-ink-3/40 rounded-tr-md",
        )}>
          {m.content}
        </div>
        <div className={cx("flex flex-wrap items-center gap-1.5 mt-1.5", !fromClient && "justify-end")}>
          {m.sender !== "client" && <MessageStatusBadge status={m.status} />}
          <SituationBadge type={m.situationType} />
          <span className="text-[11px] text-ink-3">re: {m.invoice.description} · {money(m.invoice.amount)}</span>
        </div>
        {m.escalationReason && (
          <p className="text-xs text-danger mt-1 flex items-center gap-1"><Icon name="alert" size={12} />{m.escalationReason}</p>
        )}
      </div>
      {!fromClient && (
        <span className={cx("mt-6 grid place-items-center size-7 rounded-full shrink-0", escalated ? "bg-danger-soft text-danger" : "bg-accent-soft text-accent")} aria-hidden="true">
          <Icon name={meta.icon} size={14} />
        </span>
      )}
    </div>
  );
}
