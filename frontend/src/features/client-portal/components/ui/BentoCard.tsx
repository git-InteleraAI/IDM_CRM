import React from "react";
import { SpotlightCard } from "./SpotlightCard";

interface BentoCardProps {
  title?: string;
  subtitle?: string;
  badge?: React.ReactNode;
  action?: React.ReactNode;
  icon?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  bodyClassName?: string;
  onClick?: () => void;
  clickable?: boolean;
  spotlight?: boolean;
}

export const BentoCard: React.FC<BentoCardProps> = ({
  title,
  subtitle,
  badge,
  action,
  icon,
  children,
  className = "",
  bodyClassName = "",
  onClick,
  clickable = false,
  spotlight = true,
}) => {
  const content = (
    <div className={`p-5 sm:p-6 flex flex-col h-full ${bodyClassName}`}>
      {(title || badge || action || icon) && (
        <div className="flex items-start justify-between gap-3 mb-4">
          <div className="flex items-center gap-2.5 min-w-0">
            {icon && (
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
                {icon}
              </div>
            )}
            <div className="min-w-0">
              {title && (
                <h3 className="text-sm font-bold tracking-tight text-slate-900 truncate">
                  {title}
                </h3>
              )}
              {subtitle && (
                <p className="text-2xs text-slate-500 truncate mt-0.5">
                  {subtitle}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {badge}
            {action}
          </div>
        </div>
      )}

      <div className="flex-1 min-w-0">{children}</div>
    </div>
  );

  const interactiveStyles = clickable || onClick
    ? "cursor-pointer hover:border-slate-300 hover:shadow-md transition-all duration-200 active:scale-[0.99]"
    : "shadow-xs";

  if (spotlight) {
    return (
      <SpotlightCard
        onClick={onClick}
        className={`${interactiveStyles} ${className}`}
      >
        {content}
      </SpotlightCard>
    );
  }

  return (
    <div
      onClick={onClick}
      className={`rounded-2xl border border-slate-200/80 bg-white ${interactiveStyles} ${className}`}
    >
      {content}
    </div>
  );
};
