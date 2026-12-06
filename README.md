# 游戏数据库 (Game Archive)

汇总跨平台电子游戏目录、国内外游戏奖项与创作赛事历届名单、深度开发档案与名家专题引荐、关联实质性 DLC 与原声音轨及个人收藏记录。在线访问地址为 `https://dtq1997.github.io/game-archive/`。

## 主要内容

1. **双基本对象体系与可组合分面筛选**：将抽象的「作品」与可购买的单个数字对象「版本与商品」明确区分并双向关联，其中作品承载奖项荣誉、专题研究与书单引荐、媒体与社区口碑、主创团队与题材，版本与商品承载发行商店、商品形态、区域在售状态、当前价格折扣、支持系统与持有共享状态。筛选面板支持任意标签的「包含／排除」正交组合。
2. **多区实时动态价格、历史低价与口碑叠加层**：通过 GitHub Actions 云端匿名批量接口定时刷新动态叠加层 `data/live.json` 与免费历史低价记录 `data/price_lows.json`，零个人账号凭据且不占用本机资源。配合 Cloudflare 边缘查价接口，支持 45 个地区的 Steam、Switch 与 GOG 跨区在售状态与实时比价。
3. **历届游戏奖项、专题研究与客观口碑指标**：收录综合大奖、独立设计与创作者赛事、日系与视觉小说大奖、文化馆藏与名人堂等历届获奖、提名及荣誉提及名单（含按原始公告保留的撤销与改授记录）。同时按来源严格隔离收录 GDC 报告、Game Maker's Toolkit 等深度拆解、Boss Fight Books 单作专著、《1001 Video Games》《250 Indie Games》《The CRPG Book》正典书单、满分殿堂及高质量主播原片评析，并整合 Steam 好评率、Metacritic、OpenCritic、VNDB 与 Thinky Games 指标。具体统计数字一律以站点实时页面为准。
4. **跨平台个人收藏**：同步 Steam、Nintendo Switch / Switch 2、PlayStation、GOG、Epic Games Store、EA app 与 Xbox 七大平台已拥有版本及入库日期，按所持具体版本标注家庭共享、虚拟游戏卡出借、macOS 原生运行与 Steam Deck 兼容状态。

## 数据来源与许可

- 游戏与版本基础资料参考 Wikidata (CC0 1.0)、IGDB.com、Steam 官方商店目录、Nintendo eShop / GOG 公开目录、VNDB 开放快照 (ODbL / DbCL)、Ludum Dare 社区档案 (ldjam.com)、Thinky Games、IFWiki (CC BY-SA) 与日本媒体艺术数据库 MADB (CC BY 4.0)。
- 游戏封面与小图标均通过官方公开 CDN 按需加载，仓库不存储图片原文件。
