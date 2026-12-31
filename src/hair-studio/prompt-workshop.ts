/* Route 2: Prompt Workshop templates reproducing the author's real
 * "half AI image generation + half local dye simulation" workflow. */
import type { HairCutVariantSpec } from "./types";

export const DEFAULT_CUT_VARIANTS: readonly HairCutVariantSpec[] = [
  {
    id: "base-white-tee",
    label: "原长·白T基准",
    instructionZh: "保持本人当前头发长度和发型轮廓不变，只统一换成纯白圆领棉质T恤和浅灰纯色影棚背景",
    instructionEn:
      "Keep the exact current hair length, bangs, and silhouette unchanged; only standardize clothing into a plain white crewneck cotton T-shirt and a clean light-grey studio background.",
  },
  {
    id: "fluffy-bob",
    label: "蓬松初恋波波",
    instructionZh: "剪成齐下巴到脖颈的日系蓬松空气感微卷波波头，配轻薄空气刘海与柔和外翘层次",
    instructionEn:
      "Cut into an airy, fluffy chin-to-neck Japanese textured wavy bob with wispy feathery air-bangs and softly flicked layered ends.",
  },
  {
    id: "japanese-mullet",
    label: "日系鲻鱼头 / 狼尾",
    instructionZh: "剪成高层次日系个性鲻鱼头（狼尾 / Wolf Cut），头顶蓬松、耳周轻薄碎发、后颈留出轻盈细长发尾外翘层次",
    instructionEn:
      "Cut into an edgy high-layered Japanese wolf cut / modern mullet with airy crown volume, feathered side layers around the cheeks/ears, and wispy elongated flicked nape tails.",
  },
  {
    id: "hime-cut",
    label: "漫画齐刘海公主切",
    instructionZh: "剪成二次元漫画感厚齐刘海 + 脸颊两侧利落的一刀切公主切（姬发式），后方保留柔顺层次长直发",
    instructionEn:
      "Cut into a sleek anime-inspired Hime cut with clean straight full blunt bangs, sharp cheek-length face-framing side blocks, and silky long layered straight back hair.",
  },
  {
    id: "blunt-chin-bob",
    label: "一刀切齐下巴短发",
    instructionZh: "剪成干净利落的韩系一刀切齐下巴直短发，发尾齐整微内扣，可带轻薄法式八字刘海",
    instructionEn:
      "Cut into a crisp Korean blunt chin-length straight bob with sleek clean ends and subtle airy curtain bangs.",
  },
  {
    id: "french-waves",
    label: "法式慵懒层次长卷",
    instructionZh: "保留过锁骨长发长度，做出自然法式慵懒大卷与柔和修饰颧骨的八字刘海",
    instructionEn:
      "Style into collarbone-to-chest length effortless French loose waves with soft cheekbone-framing curtain bangs.",
  },
  {
    id: "jellyfish-layers",
    label: "个性水母头层次",
    instructionZh: "剪成高辨识度的时尚水母头：上层为圆润蓬松的齐耳短波波轮廓，下层保留轻薄垂顺的长发尾形成双层反差",
    instructionEn:
      "Cut into a trendy high-fashion jellyfish haircut featuring a rounded airy ear-length bob top layer contrasted with sleek wispy long lower hair tails.",
  },
  {
    id: "pixie-short",
    label: "日系精灵超短发",
    instructionZh: "修剪成利落清爽的露耳日系少年感精灵短发，顶部蓬松有纹理，配轻薄碎刘海与服帖鬓角",
    instructionEn:
      "Cut into a crisp, airy Japanese boyish pixie short haircut revealing the ears cleanly with textured crown volume, soft wispy bangs, and neatly tapered sideburns.",
  },
  {
    id: "male-layered-crop",
    label: "男生·日系少年碎盖",
    instructionZh: "剪成自然蓬松的日系少年感纹理碎盖，空气感层次碎刘海微遮眉眼，耳周轻薄干净，后颈留出自然收尖小发尾",
    instructionEn:
      "Cut into a natural airy Japanese textured layered short crop for men with wispy feathery bangs, clean tapered sides around the ears, and subtle feathered nape layers.",
  },
  {
    id: "male-comma-waves",
    label: "男生·韩系微卷微分",
    instructionZh: "剪成韩系微卷三七/四六微分碎盖（逗号刘海），头顶蓬松自然微卷，清爽露出一小段额头修饰脸型",
    instructionEn:
      "Cut into a handsome Korean soft-wavy 6/4 comma-bangs layered haircut for men with airy volume on top and clean tapered sideburns.",
  },
  {
    id: "male-wolf-mullet",
    label: "男生·潮流狼尾鲻鱼头",
    instructionZh: "剪成高层次潮流男生狼尾鲻鱼头，顶部蓬松空气感中分/微分，耳后层次分明，后颈留出轻盈外翘狼尾发尾",
    instructionEn:
      "Cut into a trendy men's layered wolf cut / modern mullet with airy parted textured top, feathered ear-framing sides, and stylish wispy nape tails.",
  },
];

export interface PromptWorkshopOptions {
  targetStyleNote: string;
  keepOriginalColor: boolean;
}

export interface WorkshopPromptStep {
  stepNumber: number;
  id: string;
  title: string;
  subtitle: string;
  bestFor: string;
  promptZh: string;
  promptEn: string;
}

export function buildWorkshopPrompts(options: PromptWorkshopOptions): WorkshopPromptStep[] {
  const customCut = options.targetStyleNote.trim() || "修剪短 4 厘米、打薄发尾并保留轻薄刘海";
  const colorLineZh = options.keepOriginalColor
    ? "保持原本的自然深色发色和真实发丝高光（不要提前染发，方便后续在本地工具里自由调色）。"
    : "保留清晰的自然发丝质感与明暗高光，不要过度磨皮或糊成纯黑块。";
  const colorLineEn = options.keepOriginalColor
    ? "Keep natural dark hair color with crisp individual strand highlights (do NOT dye the hair yet so it can be recolored accurately later)."
    : "Preserve crisp individual hair strand texture and realistic specular highlights without flat black shadows.";

  return [
    {
      stepNumber: 1,
      id: "step-1-anchor",
      title: "第 1 步｜统一白 T 正面基准照",
      subtitle: "去掉杂乱背景和深色衣服干扰，让本地发丝抠图和浅色试色更准",
      bestFor: "Gemini 网页版（推荐） / ChatGPT 绘图",
      promptZh: [
        "请基于我上传的这张本人照片，生成一张写实棚拍半身正面照（3:4 竖图，头顶留出约 12% 空间，拍到胸口位置）：",
        "1. 严格保持我的五官、脸型、神态、皮肤质感和当前发型长度完全一致，不要美颜换脸。",
        "2. 衣服换成干净无印花的纯白色圆领棉质 T 恤，摘掉多余项链配饰。",
        "3. 背景换成均匀柔和的浅暖灰色影棚无痕背景（#EAE8E3），光线从正上方柔和打亮，不要在头发后面留深重投影。",
        `4. ${colorLineZh}`,
        "5. 85mm 人像镜头写实摄影质感，无文字、无水印、无边框。",
      ].join("\n"),
      promptEn: [
        "Edit my uploaded photo into a clean photorealistic 3:4 head-and-shoulders studio portrait facing straight forward (~12% headroom above the hair):",
        "1. Strictly preserve my exact facial features, face shape, skin texture, expression, and current hairstyle length.",
        "2. Replace clothing with a plain crisp white crewneck cotton T-shirt with no logos or accessories.",
        "3. Use a uniform soft warm light-grey seamless studio background (#EAE8E3) with even diffused front-top lighting and no harsh shadows behind the hair.",
        `4. ${colorLineEn}`,
        "5. Natural 85mm DSLR studio photography look, no text, no watermarks, no borders.",
      ].join("\n"),
    },
    {
      stepNumber: 2,
      id: "step-2-progressive-cut",
      title: "第 2 步｜递进修剪长度（多档发型对比）",
      subtitle: "在同一对话里接着发，生成 1–3 档由长到短的新发型，拖回 TonyCard 同屏对比",
      bestFor: "承接第 1 步生成的白 T 正面基准照继续对话",
      promptZh: [
        "请严格以刚刚这张白 T 影棚正面照为基准，只修改头发长度和层次，生成一张新档位对比图：",
        `1. 发型改动目标：${customCut}。`,
        "2. 严格锁定人物五官、脸型、站姿角度、构图比例、纯白圆领 T 恤和浅灰影棚背景，确保和上一张图完全对齐。",
        `3. ${colorLineZh}`,
        "4. 发丝自然真实，避免塑料假发感，无文字和水印。",
      ].join("\n"),
      promptEn: [
        "Using the exact white-T-shirt studio portrait from Step 1 as the strict reference, change ONLY the haircut length and layering:",
        `1. Haircut target: ${customCut}.`,
        "2. Keep the exact same face, expression, head position, 3:4 framing, plain white crewneck T-shirt, lighting, and seamless light-grey background so both cuts align cleanly side-by-side.",
        `3. ${colorLineEn}`,
        "4. Realistic natural hair strands, no wig look, no text or watermarks.",
      ].join("\n"),
    },
    {
      stepNumber: 3,
      id: "step-3-side-angle",
      title: "第 3 步｜生成同款发型 45° 斜侧视角（可选）",
      subtitle: "挂耳染、内层染、轮廓染和鬓角层次在斜侧视角下看得最清楚",
      bestFor: "想看双视角和挂耳染/层次效果时补拍一张斜侧",
      promptZh: [
        "请基于刚刚确认的这张正面发型照，生成同一个人的 45° 斜侧面半身棚拍照（镜头在斜前方，清晰露出侧脸轮廓、耳朵和侧后方发丝层次）：",
        "1. 严格保持同一位人物的五官特征、完全一致的头发长度/刘海/鬓角层次、同一件纯白圆领 T 恤和同一盏柔和影棚光。",
        "2. 背景同样是均匀浅暖灰色（#EAE8E3），3:4 竖图构图与正面照头肩比例保持一致。",
        `3. ${colorLineZh}`,
        "4. 写实人像摄影，无文字、无水印。",
      ].join("\n"),
      promptEn: [
        "Generate a matching 45-degree three-quarter side-angle studio portrait of the exact same person from the front portrait just approved:",
        "1. Strictly preserve the same identity, exact haircut length/bangs/side layering around the ear, same plain white crewneck T-shirt, and identical diffused studio lighting.",
        "2. Keep the same uniform soft warm light-grey seamless studio background (#EAE8E3) and matching 3:4 head-and-shoulders framing.",
        `3. ${colorLineEn}`,
        "4. Photorealistic 85mm studio portrait, no text or watermarks.",
      ].join("\n"),
    },
  ];
}
