// The two addresses of Create · Studio (/studio/images and /studio/videos): the same page, one per kind (server). The
// catalog's video model ids tell which kind a run belongs to; the Trash check is asked here once, as the Feed's page does.

import "@/components/feed/feed.css";
import "@/components/lightbox/lightbox.css";
import "@/components/trending/trending.css";
import "@/components/saved/saved.css";
import "@/components/playground/playground.css";
import "@/components/blueprints/blueprints.css";
import "@/components/studio/play/play.css";
import "@/components/studio/play/enginePicker.css";
import "./create.css";
import "./helper/helper.css";
import CreateStudio from "./CreateStudio";
import { listCatalog } from "@/lib/models/catalog";
import { createAdminClient } from "@/lib/supabase/server";
import { trashReadyServer } from "@/lib/saved/trash";
import type { StudioKind } from "@/lib/studio/play";

export default async function StudioRoute({ studio }: { studio: StudioKind }) {
  const videoModels = listCatalog({ all: true }).filter((e) => e.kind === "video").map((e) => e.id);
  const trashReady = await trashReadyServer(createAdminClient());
  return <CreateStudio studio={studio} videoModels={videoModels} trashReady={trashReady} />;
}
