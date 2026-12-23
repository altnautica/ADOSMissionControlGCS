import { BackupCard } from "@/components/config/BackupCard";
import { ConfigPage } from "@/components/config/ConfigPage";
import { CustomMapCard, MapCacheCard, OfflineBanner } from "@/components/config/OfflineMapCards";
import { FieldTilePacksCard } from "@/components/config/FieldTilePacksCard";
import { RecordingCard } from "@/components/config/RecordingCard";
import { VideoCard } from "@/components/config/VideoCard";
import { CardPairs } from "@/components/command/nodes/CardPairs";

export default function DataPage() {
  return (
    <ConfigPage titleKey="data">
      <OfflineBanner />
      <CardPairs>
        <BackupCard />
        <MapCacheCard />
        {/* The one map setting outside the map: the map's own popover cannot be
            reached on the planner before a plan exists. */}
        <CustomMapCard />
        <VideoCard />
        <RecordingCard />
        <FieldTilePacksCard />
      </CardPairs>
    </ConfigPage>
  );
}
