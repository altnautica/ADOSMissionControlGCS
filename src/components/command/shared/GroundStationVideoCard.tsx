 * verbatim and only adds a label + a live/idle status pill. The inner
    ? { label: t("live"), tone: "text-status-success" }
    <div className="rounded-lg border border-border-default bg-bg-secondary p-3 space-y-2">
      <div className="flex items-center justify-between">
        <h3 className="text-xs text-text-tertiary">
          {t("title")}
        </h3>
        <span className={cn("text-2xs", tone)}>
          {label}
        </span>
      </div>
      <VideoFeedCard droneId={nodeId} downlink />
    </div>