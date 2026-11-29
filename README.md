# 游戏数据库 (Game Archive)

汇总跨平台电子游戏目录、30 个国内外游戏奖项与创作赛事历届完整名单、关联实质性 DLC 与原声音轨及个人收藏记录。在线访问地址为 `https://dtq1997.github.io/game-archive/`。

## 主要内容

1. **双基本对象体系与可组合分面筛选**：将抽象的「作品」与可购买的单个数字对象「版本与商品」明确区分并双向关联，其中作品承载奖项荣誉、媒体与社区口碑、主创团队与题材，版本与商品承载发行商店、商品形态、区域在售状态、当前价格折扣、支持系统与持有共享状态。筛选面板采用类似 VNDB 的双栏正交分面设计，在「作品」视图下按存在量词匹配旗下任一版本满足条件的作品，在「版本与商品」视图下直接检索单个游戏本体、合集、实质性 DLC、原声音轨或非实质性附加项；结合商店描述与各厂商商业化规则，将实质性可玩扩展同纯外观皮肤、语音包、设定集及数值消耗品严格区分。
2. **四区实时动态价格、锁区对照与口碑叠加层**：通过 GitHub Actions 云端匿名批量接口定时自动刷新独立的动态叠加层 `data/live.json`，零个人账号凭据、不经由个人本地网络。实时追踪全库逾 7.1 万个 Steam 游戏、DLC 与原声音轨在**国区 ¥、港区 HK$、日区 JP¥ 与美区 $** 四个区域的当前售价、特卖折扣比例、精确到秒的特卖截止时间（到期前端自动失效恢复原价）、区域锁区与上下架状态、Steam Deck 官方兼容性及玩家好评率，并同步更新 Metacritic、OpenCritic 与 VNDB 实时评分。切换顶部价格区域后，在售状态、锁区提示以及按当前区域价格从低到高、从高到低排序均严格跟随所选区域货币。
3. **历届游戏奖项与客观口碑指标**：收录 TGA（含 2026 入围名单与前身 Spike VGA）、D.I.C.E.、GDCA（含前身 Spotlight 与荣誉提及）、BAFTA、金摇杆奖、SXSW 游戏大奖、纽约游戏大奖、IGF、IndieCade、Ludum Dare（LD0 至 LD60 共 63 届）、Thinky Awards、IFComp、XYZZY、A MAZE. 柏林奖、日本游戏大赏、日本文化厅媒体艺术祭、Fami 通·电击游戏大奖、CEDEC 日本开发者大奖、萌游戏大赏、Getchu 美少女游戏大赏、世界电子游戏名人堂、纽约现代艺术博物馆（MoMA）永久收藏、雨果奖、星云奖、皮博迪奖与 Steam 大奖共 30 个系列 531 届记录，同时整合 Steam 好评如潮、Metacritic 高分、OpenCritic 高分、VNDB 贝叶斯高分与 Thinky Games 精选解谜库等客观指标。
4. **跨平台个人收藏**：每日定时同步 Steam、Nintendo、PlayStation、GOG、Epic Games Store、EA app 与 Xbox 七大平台已拥有版本及入库日期，按所持具体版本标注 Steam 家庭共享、Switch 虚拟游戏卡出借、macOS 原生运行与 Steam Deck 兼容状态。

## 数据来源与许可

- 游戏与版本基础资料参考 Wikidata (CC0 1.0)、IGDB.com、Steam 官方商店目录、VNDB 开放快照 (ODbL / DbCL)、Ludum Dare 社区档案 (ldjam.com)、Thinky Games、IFWiki (CC BY-SA) 与日本媒体艺术数据库 MADB (CC BY 4.0)。
- 游戏封面与小图标均通过官方公开 CDN 按需加载，仓库不存储图片原文件。
