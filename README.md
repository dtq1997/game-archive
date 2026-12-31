# 游典 · Ludex

跨平台电子游戏目录、历届荣誉档案与多区价格查询站. 默认以纯公开访客模式浏览, 仓库不含任何个人账号凭据或私人收藏数据.

在线访问: https://dtq1997.github.io/game-archive/

## 核心内容

1. **作品与发行版本双体系**: 将抽象的「作品」与具体可购买的数字或实体「发行版本」明确分离并双向关联. 作品页提供覆盖制作体制、游玩时长、知名度与游玩方式的四轴概况, 配有七维 149 项分类体系、多平台版本矩阵、职员表与关联系列脉络; 筛选面板支持任意条件的「包含 / 排除」正交组合.
2. **历届荣誉、展映选集与典藏文献**: 完整整理 62 项国内外电子游戏奖项与创作赛事历届名单（含按官方原始记录保留的撤销与改授记录, 作品页支持六轴获奖领域分布图）, 并收录 20 项展映选集与 32 项专著书单、开发演讲与设计拆解专题.
3. **创作者、厂商与游戏系列档案**: 覆盖 8 万余位创作者、1.5 万余家开发与发行厂商以及 3,800 余个游戏系列, 支持按职能部门、年代、代表作与合作关系交叉检索.
4. **45 地区实时比价与按需分片架构**: 静态目录与详情全面按需分片加载（`boot_catalog.json`、`catalog/`、`works/`、`releases/`、`awards/`、`credits/`、`people/`、`companies/`、`vn/`）, 配合浏览器缓存与定时更新的多区价格叠加层（`live.json`、`price_lows.json`、`multistore_prices.json`）及边缘查价接口, 支持 Steam、Nintendo eShop 与 GOG 共 45 个地区的在售状态、当前折扣与历史低价查询.
5. **可选多用户个人收藏**: 支持 Steam 登录云端同步、免登录输入公开 Steam ID 临时预览、手动标记 Steam / Nintendo eShop / PlayStation / GOG / Epic Games Store / EA app / Xbox / itch.io / Ubisoft Connect 九大商店及实体卡带或虚拟游戏卡、记录游玩状态与十分制评分、多格式导入导出, 以及按需开启 `#u/<handle>` 公开收藏主页.

## 公开数据来源

- 基础资料与口碑参考 Wikidata (CC0 1.0)、IGDB、Steam 官方商店目录、Nintendo eShop 与 GOG 公开目录、VNDB 开放数据 (ODbL / DbCL)、Ludum Dare 社区档案、Thinky Games、IFWiki (CC BY-SA) 及日本媒体艺术数据库 MADB (CC BY 4.0).
- 游戏封面与图标均从官方公开 CDN 按需加载, 仓库不存储图片原文件.
