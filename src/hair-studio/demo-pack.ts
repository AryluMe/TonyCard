/* Loader for built-in AI-generated virtual model sample pack (zero real-human PII). */
import type { HairGeo, HairStyleRuntime, HairViewRuntime } from "./types";
import { blobToCanvas, maskBlobToCanvas } from "./storage";
import { buildSyntheticDemoStyle } from "./mask-tools";

interface DemoManifestEntry {
  id: string;
  label: string;
  modelGroup?: string;
  frontImage: string;
  frontMask: string;
  frontGeo: HairGeo;
  sideImage?: string;
  sideMask?: string;
  sideGeo?: HairGeo;
}

interface DemoManifest {
  version: number;
  note: string;
  styles: DemoManifestEntry[];
}

async function fetchBlob(url: string): Promise<Blob> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.blob();
}

export async function loadVirtualDemoStyles(): Promise<HairStyleRuntime[]> {
  try {
    const res = await fetch("./demo-pack/manifest.json");
    if (!res.ok) throw new Error("demo manifest unavailable");
    const manifest = (await res.json()) as DemoManifest;
    if (!Array.isArray(manifest.styles) || manifest.styles.length === 0) {
      throw new Error("empty demo manifest");
    }

    const styles = await Promise.all(
      manifest.styles.map(async (item, i): Promise<HairStyleRuntime> => {
        const [frontImgBlob, frontMaskBlob, sideImgBlob, sideMaskBlob] = await Promise.all([
          fetchBlob(`./demo-pack/${item.frontImage}`),
          fetchBlob(`./demo-pack/${item.frontMask}`),
          item.sideImage ? fetchBlob(`./demo-pack/${item.sideImage}`) : Promise.resolve(null),
          item.sideMask ? fetchBlob(`./demo-pack/${item.sideMask}`) : Promise.resolve(null),
        ]);

        const { canvas: frontBase, nativeSize: frontNative } = await blobToCanvas(frontImgBlob, 1080);
        const frontMask = await maskBlobToCanvas(frontMaskBlob, frontBase.width, frontBase.height);
        const frontView: HairViewRuntime = {
          base: frontBase,
          mask: frontMask,
          geo: { ...item.frontGeo, side: false },
          nativeSize: frontNative,
        };

        let sideView: HairViewRuntime | null = null;
        if (sideImgBlob && sideMaskBlob) {
          const { canvas: sideBase, nativeSize: sideNative } = await blobToCanvas(sideImgBlob, 1080);
          const sideMask = await maskBlobToCanvas(sideMaskBlob, sideBase.width, sideBase.height);
          sideView = {
            base: sideBase,
            mask: sideMask,
            geo: { ...(item.sideGeo ?? {}), side: true },
            nativeSize: sideNative,
          };
        }

        return {
          id: `demo-${item.id}`,
          label: item.label,
          modelGroup: item.modelGroup,
          views: [frontView, sideView],
          persisted: false,
          source: "demo",
          isVirtualDemo: true,
          createdAt: i,
        };
      }),
    );
    return styles;
  } catch {
    return [buildSyntheticDemoStyle()];
  }
}
