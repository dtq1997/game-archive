
export const DOM_KEYS = [
  "goty_grand", "design_innovation", "narrative_character", "visual_art",
  "audio_performance", "tech_engineering", "indie_impact", "genre_platform",
];
export const DOM_INDEX = Object.fromEntries(DOM_KEYS.map((k, i) => [k, i]));
export const DOM_SHORT_ZH = ["综合大奖", "玩法设计", "剧本角色", "美术动画", "音乐演出", "技术工程", "独立游戏 / 首作 / 社会议题", "分类奖"];

export const SPEC_TAG_DEFS = [
  ["puzzle_craft", "谜题设计"],
  ["control_feel", "操控手感"],
  ["system_altctrl", "系统机制 / 特殊控制器"],
  ["interactive_music", "互动音频"],
  ["horror", "恐怖惊悚游戏"],
  ["vr_xr", "VR / XR"],
  ["tabletop_strategy", "数字桌游 / 策略游戏"],
  ["adventure_if", "互动小说 / 冒险游戏"],
  ["rpg_craft", "角色扮演游戏"],
  ["accessibility", "无障碍设计"],
  ["localization", "本地化"],
  ["underrated_youth", "被低估作品 / 少儿评选"],
];
export const SPEC_TAG_INDEX = Object.fromEntries(SPEC_TAG_DEFS.map(([k], i) => [k, i]));

export const POOL_MASK_BITS = {
  igf_entered: 1,
  igf_snubbed: 2,
  igf_multi: 4,
  showcase_any: 8,
  day_of_devs_megabooth: 16,
  ludonarracon_wholesome: 32,
  cerebral_warp: 64,
  thinky_essential: 128,
  thinky_favorite: 256,
  ifdb_alltime: 512,
  designer_lineage: 1024 | 2048,
};

export const ACQ_STORE_BITS = {
  itch: 1,
  gog: 2,
  epic: 4,
  nintendo_eshop: 8,
  playstation_store: 16,
  xbox_store: 32,
  web_free: 64,
  mobile: 128,
  vn_store: 256,
  retro_archival: 512 | 1024,
  steam_lineage: 2048,
  ea_app: 4096,
  nintendo_nso: 8192,
  ubisoft_store: 16384,
};

export const FACET_CHIP_LABELS = {
  award: {
    any_award: "有奖项记录",
    winner: "获奖或入选",
    finalist: "提名或入围",
    mention: "荣誉提及",
    multi: "多项获奖",
    prerelease: "发售前获选",
    none: "无奖项记录",
  },
  dom: {
    "cons:any": "同类别获 ≥ 2 个奖项认可",
    "cons:design_innovation": "玩法设计获 ≥ 2 个奖项认可",
    "cons:narrative_character": "剧本角色获 ≥ 2 个奖项认可",
    "cons:visual_art": "美术动画获 ≥ 2 个奖项认可",
    "cons:audio_performance": "音乐演出获 ≥ 2 个奖项认可",
    "cons:goty_grand": "综合大奖获 ≥ 2 个奖项认可",
    "dom:design_innovation": "类别：玩法设计",
    "dom:narrative_character": "类别：剧本角色",
    "dom:visual_art": "类别：美术动画",
    "dom:audio_performance": "类别：音乐演出",
    "dom:tech_engineering": "类别：技术工程",
    "dom:indie_impact": "类别：独立游戏 / 首作 / 社会议题",
    "dom:goty_grand": "类别：综合大奖",
    "pool:igf_snubbed": "曾报名 IGF 但未入围",
    "pool:igf_multi": "参加过至少两届 IGF",
    "pool:igf_entered": "有 IGF 报名记录",
    "pool:not_igf": "无 IGF 报名记录",
    "pool:curated_zero_award": "无正式奖项 · 入选展会或推荐",
    "pool:showcase_any": "入选独立游戏展或展映",
    "pool:day_of_devs_megabooth": "Day of the Devs 或 Indie MEGABOOTH",
    "pool:ludonarracon_wholesome": "LudoNarraCon 或 Wholesome Direct",
    "pool:cerebral_warp": "Cerebral 解谜节或 Warp Door",
    "pool:thinky_essential": "Thinky 入门推荐代表作",
    "pool:ifdb_alltime": "互动小说票选 Top 50",
    "pool:designer_lineage": "设计灵感 / 自制战役",
    ...Object.fromEntries(SPEC_TAG_DEFS.map(([k, v]) => [`tag:${k}`, `方向：${v}`])),
  },
  qual: {
    has_desc: "有作品介绍",
    thinky: "Thinky 解谜",
    steam_overwhelming: "Steam 好评如潮",
    mc_90: "Metacritic ≥ 90",
    mc_85: "Metacritic ≥ 85",
    oc_90: "OpenCritic ≥ 90",
    oc_85: "OpenCritic ≥ 85",
    vndb_85: "VNDB ≥ 8.5",
    vndb_80: "VNDB ≥ 8.0",
    recognized_any: "有奖项或高评价",
  },
  rkind: {
    game: "游戏本体",
    dlc_substantive: "扩展 DLC",
    soundtrack: "游戏原声带",
    bundle: "合集包",
    dlc_minor: "外观道具",
    demo: "试玩版",
    other: "其他商品",
  },
  prod: {
    game: "单独发售",
    dlc: "作为 DLC 发售",
    comp: "收录于合集",
  },
  lang: { hans: "官方简体中文", hant: "官方繁体中文", audio: "中文配音", zh: "含中文" },
  drm: {
    free: "提供无 DRM 版",
    no_denuvo: "排除已知 Denuvo",
    offline: "排除已知全程联网",
  },
  deal: {
    low: "处于历史最低价",
    near: "距历史最低价 10% 以内",
    sale: "打折中",
    sale_50: "5 折及以下",
    sale_75: "2.5 折及以下",
    free: "免费",
    priced: "付费",
  },
  own: {
    owned: "已拥有",
    unowned: "未拥有",
    share_any: "支持共享",
    steam_family: "Steam 家庭共享",
    switch_card: "Switch 虚拟游戏卡",
    gog_drm_free: "GOG 无 DRM",
    borrowed: "家庭共享借入",
  },
  res: {
    "grp:study": "深度报告或解析",
    "grp:dev_talk": "开发回顾 (GDC 等)",
    "grp:design_essay": "机制解析 (GMTK 等)",
    "grp:monograph_canon": "典藏书目",
    "grp:som": "谜之声",
    "grp:dunkey": "游戏驴子",
    "grp:connoisseur_pick": "播主推荐",
    "grp:showcase_direct": "直面会 / 独立展映",
    "grp:any": "任一专题、书单或视频收录",
  },
  mp: {
    couch: "同屏本地多人",
    local_coop: "本地合作",
    local_vs: "本地对抗",
    local_coop_pure: "仅本地合作 (非对抗)",
    couch_4p: "本地 4 人及以上",
    lan_wireless: "多机无线 / 局域网",
    remote_share: "远程同乐 / 游戏分享",
    online_coop: "在线合作",
    online_vs: "在线对战",
    single: "单人游玩",
    single_only: "仅支持单人",
  },
  dur: {
    short: "短篇 · 5 小时内",
    medium: "中短篇 · 5–15 小时",
    long: "中长篇 · 15–40 小时",
    xlong: "长篇 · 40 小时以上",
    open: "无固定时长",
  },
  reach: {
    famous: "广为人知",
    known: "知名",
    modest: "小有名气",
    niche: "小众",
    unknown: "资料不足",
  },
  scale: {
    indie_12: "个人及独立团队",
    indie_13: "非大型厂商",
    micro: "个人或微型团队",
    indie: "独立团队",
    partner: "中型制作",
    major: "大型厂商主力团队",
    unknown: "暂未判定",
  },
};

export const REACH_KEY_BY_TIER = ["unknown", "niche", "modest", "known", "famous"];
export const REACH_LABEL_BY_TIER = { 4: "广为人知", 3: "知名", 2: "小有名气", 1: "小众", 0: "资料不足" };
export const SCALE_KEY_BY_TIER = ["unknown", "micro", "indie", "partner", "major"];
export const SCALE_LABEL_BY_TIER = { 1: "个人或微型团队", 2: "独立团队", 3: "中型制作", 4: "大型厂商主力团队", 0: "暂未判定" };

export const MP_BITS = {
  SINGLE: 1,
  COUCH: 2,
  LOCAL_COOP: 4,
  LOCAL_VS: 8,
  LAN_WIRELESS: 16,
  ONLINE: 32,
  ONLINE_COOP: 64,
  ONLINE_VS: 128,
  SPLITSCREEN: 256,
  REMOTE_SHARE: 512,
  COOP_MANDATORY: 1024,
  CROSSPLAY: 2048,
};

export const RES_GROUP_LABELS = {
  dev_talk: "开发回顾",
  design_essay: "机制解析",
  monograph_canon: "典藏书目",
  connoisseur_pick: "播主推荐",
  showcase_direct: "直面会 / 独立展映",
};
export const RES_GROUP_BITS = {
  dev_talk: 1,
  design_essay: 2,
  monograph_canon: 4,
  connoisseur_pick: 8,
  showcase_direct: 16,
  som: 32,
  study: 64,
  dunkey: 128,
};
export const RES_ROLE_LABELS = ["以本作为主题", "重点案例", "入选记录", "实况或评测推荐", "片段提及"];

export const MS_STORE_BY_CODE = {
  1: "nintendo_eshop",
  2: "gog",
  3: "epic",
  4: "playstation_store",
  5: "xbox_store",
  6: "ea_app",
};
export const MS_SYS_BITS = {
  "Windows": 1,
  "macOS": 2,
  "Linux": 4,
  "Nintendo Switch": 8,
  "Nintendo Switch 2": 16,
  "PlayStation 4": 32,
  "PlayStation 5": 64,
  "Xbox One": 128,
  "Xbox Series X|S": 256,
};

export const RTAX_BIT_DEFS = [
  [2, "rel.remaster_edition", "高清复刻版", "is-remaster"],
  [4, "rel.nextgen_upgrade", "次世代增强版", "is-nextgen"],
];
export const RTAX_BIT_BY_ID = new Map(RTAX_BIT_DEFS.map(([bit, id]) => [id, bit]));
