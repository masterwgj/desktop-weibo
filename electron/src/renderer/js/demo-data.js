// 离线演示数据 —— 全部为虚构账号与虚构内容，仅用于展示新版界面与交互
import { nextDayAt } from './utils.js';

export const DEMO_ME_ID = 'u_wenshao';

export function buildDemoData(now = Date.now()) {
  const ago = (m) => new Date(now - m * 60000).toISOString();

  const users = {
    u_wenshao: {
      id: 'u_wenshao', name: '文少', handle: 'wenshao', role: '桌面微博作者', verified: null,
      avatar: 'assets/brand/bluebird.png',
      bio: '2013 年写下桌面微博 v0.1.1，2026 年把它重新带回桌面。一只蓝鸟，十三年没换。',
      followers: 2031, friends: 128, posts: 366, mutual: 86, followed: true,
    },
    u_tech: {
      id: 'u_tech', name: '微博科技君', handle: 'weibo_tech', role: '科技数码博主', verified: 'yellow',
      avatar: 'assets/demo/avatar-tech.jpg',
      bio: '关注科技与人文的十字路口｜演示账号，内容为虚构',
      followers: 1280000, friends: 312, posts: 9821, mutual: 45, followed: true,
    },
    u_azhen: {
      id: 'u_azhen', name: '荔湾阿珍', handle: 'azhen_eat', role: '美食博主', verified: 'yellow',
      avatar: 'assets/demo/avatar-azhen.jpg',
      bio: '识饮识食，人生积极｜广州土著｜演示账号',
      followers: 356000, friends: 268, posts: 2140, mutual: 12, followed: true,
    },
    u_runner: {
      id: 'u_runner', name: '珠江夜跑团', handle: 'pearl_runners', role: '运动博主', verified: 'blue',
      avatar: 'assets/demo/avatar-runner.jpg',
      bio: '每周二四六晚 8 点，海珠桥底集合｜演示账号',
      followers: 88200, friends: 154, posts: 980, mutual: 8, followed: true,
    },
    u_cat: {
      id: 'u_cat', name: '猫舍值班员', handle: 'cat_duty', role: '萌宠博主', verified: 'yellow',
      avatar: 'assets/demo/avatar-cat.jpg',
      bio: '家里有 6 只猫，没有一只是我的｜演示账号',
      followers: 520000, friends: 190, posts: 1530, mutual: 5, followed: true,
    },
    u_coffee: {
      id: 'u_coffee', name: '代码与咖啡', handle: 'code_n_coffee', role: '程序员 · 独立开发者', verified: 'yellow',
      avatar: 'assets/demo/avatar-coffee.jpg',
      bio: '写代码，冲咖啡，偶尔写点有用的东西｜演示账号',
      followers: 210000, friends: 240, posts: 1260, mutual: 19, followed: true,
    },
    u_weather: {
      id: 'u_weather', name: '羊城天气', handle: 'gz_weather', role: '气象服务 · 演示账号', verified: 'blue',
      avatar: 'assets/demo/avatar-weather.jpg',
      bio: '关注羊城阴晴冷暖，信息仅供参考（演示数据）',
      followers: 430000, friends: 88, posts: 7420, mutual: 2, followed: true,
    },
    u_chen: {
      id: 'u_chen', name: '独立开发者老陈', handle: 'old_chen_dev', role: '互联网科技博主', verified: 'yellow',
      avatar: 'assets/demo/avatar-chen.jpg',
      bio: '一个人做产品，慢慢来比较快｜演示账号',
      followers: 76000, friends: 302, posts: 640, mutual: 21, followed: true,
    },
    u_film: {
      id: 'u_film', name: '胶片日记', handle: 'film_diary', role: '摄影博主', verified: 'yellow',
      avatar: 'assets/demo/avatar-film.jpg',
      bio: '用胶片记录广州的日常｜演示账号',
      followers: 141000, friends: 176, posts: 890, mutual: 7, followed: true,
    },
    u_library: {
      id: 'u_library', name: '广州图书馆', handle: 'gz_library', role: '文化机构 · 演示账号', verified: 'blue',
      avatar: 'assets/demo/avatar-library.jpg',
      bio: '书与你，都在这里（演示账号）',
      followers: 198000, friends: 57, posts: 3120, mutual: 0, followed: false,
    },
  };

  const repostOf = (id, authorId, text, images = [], mins = 8, counts = {}) => ({
    id, authorId, text, images, createdAt: ago(mins),
    repostCount: counts.repostCount || 0, commentCount: counts.commentCount || 0,
  });

  const posts = [
    {
      id: 'p01', authorId: 'u_wenshao', createdAt: ago(8), source: '桌面微博 · 文少重制版', pinned: true,
      text: '#桌面微博重制版# 十三年后，我把 2013 年写的「桌面微博」重新做了一遍。\n\n左上角的蓝鸟还在，托盘里的「文少微博客户端」还在，连那句写错的「copyrihtt:wenguangjie」我也没舍得改。\n\n只是这一次，它有了深色模式、图片九宫格、定时发布和五个快捷登录位。旧的不去，新的也来。',
      images: ['assets/demo/app-home.jpg', 'assets/legacy/droplets-blue-2013.jpg'],
      repostCount: 236, likeCount: 1820, readCount: 12800, liked: false, favorited: true, later: false,
    },
    {
      id: 'p02', authorId: 'u_tech', createdAt: ago(22), source: '微博网页版',
      text: '2013 年那会儿还在用 WinForms 拖控件，现在的小朋友可能都没见过。能把旧图标找回来重绘，这份念想值一个转发。',
      images: [],
      repost: repostOf('p01', 'u_wenshao', '#桌面微博重制版# 十三年后，我把 2013 年写的「桌面微博」重新做了一遍。……旧的不去，新的也来。', ['assets/demo/app-home.jpg'], 8, { repostCount: 236, commentCount: 9 }),
      repostCount: 12, likeCount: 88, readCount: 2100, liked: false, favorited: false, later: false,
    },
    {
      id: 'p03', authorId: 'u_azhen', createdAt: ago(45), source: 'iPhone 16 Pro',
      text: '周六的早上，从一盅两件开始。\n\n虾饺要现蒸的，皮才透；烧卖上面的虾仁要弹牙；普洱要滚水冲。\n\n#广州早茶到底有多卷# 你们今天饮咗茶未？',
      images: ['assets/demo/dimsum.jpg'],
      repostCount: 56, likeCount: 620, readCount: 8900, liked: false, favorited: false, later: false,
    },
    {
      id: 'p04', authorId: 'u_runner', createdAt: ago(70), source: 'Android',
      text: '今晚的珠江，是橘子汽水味的。\n\n六点半海珠桥底集合，慢跑 5 公里，看日落，吹江风。新手也欢迎，跑不动就走，走不动就坐下来看船。#珠江边的日落#',
      images: ['assets/demo/sunset.jpg'],
      repostCount: 34, likeCount: 410, readCount: 5600, liked: true, favorited: false, later: false,
    },
    {
      id: 'p05', authorId: 'u_cat', createdAt: ago(100), source: '桌面微博 · 文少重制版',
      text: '值班员今日观察：太阳移到窗台第三块瓷砖的时候，橘座会翻个身，把肚皮交给阳光。\n\n#猫咪的一百种睡姿# 请问你家猫今天睡了几小时？',
      images: ['assets/demo/cat.jpg'],
      repostCount: 88, likeCount: 1500, readCount: 21000, liked: true, favorited: false, later: false,
    },
    {
      id: 'p06', authorId: 'u_coffee', createdAt: ago(125), source: 'MacBook Pro',
      text: '把工位收拾了一遍，换了套橙蓝键帽。橙色代表对生活的热情，蓝色代表对 Bug 的冷静。#当代人的桌面搭子#',
      images: ['assets/demo/desk.jpg', 'assets/demo/latte.jpg'],
      repostCount: 18, likeCount: 230, readCount: 3400, liked: false, favorited: true, later: false,
    },
    {
      id: 'p07', authorId: 'u_library', createdAt: ago(150), source: '微博网页版',
      text: '周末荐书｜《城市的记忆》《广州旧影》《把时间当作朋友》。\n\n窗外有树，桌上有书，杯里有茶。欢迎来馆里坐坐，不用消费，空调很足。',
      images: ['assets/demo/books.jpg'],
      repostCount: 22, likeCount: 180, readCount: 2900, liked: false, favorited: false, later: false,
    },
    {
      id: 'p08', authorId: 'u_weather', createdAt: ago(180), source: '微博专业版',
      text: '【广州·周末天气】今天多云到晴，24～30℃，吹轻微东南风。\n\n早晚有点凉，出门记得带件薄外套；午后紫外线较强，注意补水。\n\n（演示数据，仅供界面展示）',
      images: [],
      repostCount: 9, likeCount: 76, readCount: 1800, liked: false, favorited: false, later: false,
    },
    {
      id: 'p09', authorId: 'u_film', createdAt: ago(200), source: 'iPhone 16 Pro',
      text: '雨停之前，玻璃替这座城市记了笔记。\n\n#胶片日记# #广州周末去哪儿#',
      images: ['assets/demo/rain.jpg'],
      repostCount: 31, likeCount: 520, readCount: 7600, liked: false, favorited: false, later: false,
    },
    {
      id: 'p10', authorId: 'u_chen', createdAt: ago(230), source: 'Android',
      text: '一个人做产品第 47 天。\n\n今天把「定时发布」做完了：写好的内容先放进队列，到点自动发出去。技术不难，难的是让人相信它真的会发出去。\n\n顺便说一句，十多年前有个哥们做的桌面微博也有「定时发」这个小按钮，翻他代码的时候看到了。',
      images: [],
      repostCount: 44, likeCount: 290, readCount: 5100, liked: true, favorited: false, later: true,
    },
    {
      id: 'p11', authorId: 'u_runner', createdAt: ago(270), source: '桌面微博 · 文少重制版',
      text: '昨晚夜游珠江，顺手录了 30 秒。桥上的灯和水里的灯，是两种颜色。',
      images: [],
      video: { poster: 'assets/demo/video-poster.jpg', duration: '00:32', title: '夜游珠江 · 30 秒' },
      repostCount: 19, likeCount: 305, readCount: 6200, liked: false, favorited: false, later: false,
    },
    {
      id: 'p12', authorId: 'u_wenshao', createdAt: ago(300), source: '桌面微博 · 文少重制版',
      text: '翻出 2013 年那个压缩包，配置里还留着五个快捷登录位。\n\n新版照旧留了五个：一个给现在的我，四个给曾经借过电脑给我测试的朋友。\n\n#2013年的互联网记忆#',
      images: ['assets/legacy/loginback-2013.png'],
      repostCount: 67, likeCount: 504, readCount: 9800, liked: false, favorited: false, later: false,
    },
    {
      id: 'p13', authorId: 'u_tech', createdAt: ago(330), source: '微博网页版',
      text: '微博开放平台的 OAuth 2.0 授权流程整理好了，想做第三方客户端的可以看看。现在很多接口都需要单独申请权限，个人开发者能调用的范围比以前小了不少。',
      images: [],
      link: {
        title: '微博开放平台 · API 文档', desc: 'OAuth 2.0 授权接口、微博接口、评论接口与用户接口一览',
        url: 'https://open.weibo.com/wiki/API', site: 'open.weibo.com', thumb: 'assets/demo/city-morning.jpg',
      },
      repostCount: 25, likeCount: 198, readCount: 4400, liked: false, favorited: true, later: false,
    },
    {
      id: 'p14', authorId: 'u_azhen', createdAt: ago(360), source: 'iPhone 16 Pro',
      text: '下班路过糖水铺，点了一碗凤凰奶糊。老板娘说今天冻的，食完暖粒粒。',
      images: [],
      poll: {
        question: '你喝糖水站哪一派？',
        options: [
          { label: '双皮奶', votes: 456 }, { label: '杨枝甘露', votes: 337 },
          { label: '凤凰奶糊', votes: 196 }, { label: '绿豆沙', votes: 97 },
        ],
        voted: null, total: 1086,
      },
      repostCount: 15, likeCount: 140, readCount: 2600, liked: true, favorited: false, later: false,
    },
    {
      id: 'p15', authorId: 'u_cat', createdAt: ago(420), source: '微博网页版',
      text: '上周捡到的一盆绿芽，居然撑过了我出差三天。生命力这东西，有时候真让人不好意思偷懒。',
      images: ['assets/demo/sprout.jpg'],
      repostCount: 12, likeCount: 260, readCount: 3900, liked: false, favorited: true, later: false,
    },
    {
      id: 'p16', authorId: 'u_film', createdAt: ago(480), source: 'iPhone 16 Pro',
      text: '清晨六点的珠江新城，云比她先醒。',
      images: ['assets/demo/city-morning.jpg'],
      repostCount: 40, likeCount: 610, readCount: 8300, liked: true, favorited: false, later: false,
    },
    {
      id: 'p17', authorId: 'u_chen', createdAt: ago(540), source: 'Android',
      text: '周末去爬山，建议把所有焦虑都留在山脚下。\n\n回来路上顺便把桌面微博 2.0 装上了，别说，还真有点当年那个味儿。',
      images: ['assets/demo/sea.jpg'],
      repostCount: 17, likeCount: 205, readCount: 3100, liked: false, favorited: false, later: true,
    },
    {
      id: 'p18', authorId: 'u_wenshao', createdAt: ago(600), source: '桌面微博 · 文少重制版',
      text: '@代码与咖啡 你上次问的托盘菜单，新版保留了：在线、隐身、忙碌、离开四个状态，一个没少。\n\n另外「切换用户」也还在，点开就是当年的快捷登录框。',
      images: [],
      repostCount: 8, likeCount: 133, readCount: 2400, liked: false, favorited: false, later: false,
    },
    {
      id: 'p19', authorId: 'u_coffee', createdAt: ago(660), source: '桌面微博 · 文少重制版',
      text: '深夜写代码，收音机里放着不知道名字的老歌。\n\n#咖啡续命指南# 今晚是第三杯，不建议模仿。',
      images: ['assets/demo/night-desk.jpg'],
      repostCount: 21, likeCount: 312, readCount: 4700, liked: true, favorited: false, later: false,
    },
    {
      id: 'p20', authorId: 'u_runner', createdAt: ago(780), source: 'Android',
      text: '周日早上沿江慢跑 10 公里，补给站有冰镇电解质水。\n\n#广州周末去哪儿# 下周想来的评论区扣 1，我统计人数。',
      images: [],
      repostCount: 7, likeCount: 65, readCount: 1300, liked: false, favorited: false, later: false,
    },
    {
      id: 'p21', authorId: 'u_tech', createdAt: ago(840), source: '微博网页版',
      text: '用了十年的机械键盘终于退役了，新键盘是橙蓝配色。\n\n#程序员的手写浪漫#',
      images: ['assets/demo/keyboard.jpg'],
      repostCount: 30, likeCount: 405, readCount: 6200, liked: false, favorited: false, later: false,
    },
    {
      id: 'p22', authorId: 'u_azhen', createdAt: ago(960), source: 'iPhone 16 Pro',
      text: '我阳台那盆薄荷也是，越不管越疯长。',
      images: [],
      repost: repostOf('p15', 'u_cat', '上周捡到的一盆绿芽，居然撑过了我出差三天。生命力这东西，有时候真让人不好意思偷懒。', ['assets/demo/sprout.jpg'], 420),
      repostCount: 5, likeCount: 70, readCount: 1500, liked: false, favorited: false, later: false,
    },
    {
      id: 'p23', authorId: 'u_weather', createdAt: ago(1200), source: '微博专业版',
      text: '晚安，广州。明天见。',
      images: ['assets/demo/canton-night.jpg'],
      repostCount: 14, likeCount: 233, readCount: 4100, liked: false, favorited: false, later: false,
    },
    {
      id: 'p24', authorId: 'u_library', createdAt: ago(1560), source: '微博网页版',
      text: '闭馆音乐响起的时候，还有人在靠窗的位置不肯走。\n\n没关系，书明天还在。',
      images: [],
      repostCount: 6, likeCount: 91, readCount: 1700, liked: false, favorited: false, later: false,
    },
    {
      id: 'p25', authorId: 'u_wenshao', createdAt: ago(1800), source: '桌面微博 · 文少重制版',
      text: '整理旧代码的时候发现，2013 年那个版本只有 600 多 KB，却能登录、看关注、发微博、传一张图、定时发、还能记住五个账号。\n\n现在的版本大了几百倍，但想做好的事情没变：让你在电脑上舒舒服服刷微博。',
      images: [],
      repostCount: 102, likeCount: 1120, readCount: 15600, liked: false, favorited: false, later: false,
    },
    {
      id: 'p26', authorId: 'u_cat', createdAt: ago(2040), source: '微博网页版',
      text: '橘座今天称重：7.8 公斤。医生说要注意饮食。它说它只是毛多。',
      images: [],
      repostCount: 23, likeCount: 480, readCount: 7200, liked: false, favorited: false, later: false,
    },
    {
      id: 'p27', authorId: 'u_coffee', createdAt: ago(2400), source: 'MacBook Pro',
      text: '新版桌面微博把「评论」收进了详情页，我觉得挺好，首页终于清净了。',
      images: [],
      repostCount: 11, likeCount: 96, readCount: 2300, liked: false, favorited: false, later: false,
    },
    {
      id: 'p28', authorId: 'u_tech', createdAt: ago(2760), source: '微博网页版',
      text: '如果 2013 年的你知道 2026 年还有人把当时写的小客户端重做一遍，会不会觉得很酷。',
      images: [],
      repost: repostOf('p25', 'u_wenshao', '整理旧代码的时候发现，2013 年那个版本只有 600 多 KB……让你在电脑上舒舒服服刷微博。', [], 1800),
      repostCount: 9, likeCount: 150, readCount: 2800, liked: false, favorited: false, later: false,
    },
    {
      id: 'p29', authorId: 'u_azhen', createdAt: ago(170), source: 'iPhone 16 Pro',
      text: '@文少 你那个新客户端装上了，左边那只蓝鸟好像胖了一圈，好得意。#桌面微博重制版# 什么时候请饮茶？',
      images: [],
      repostCount: 6, likeCount: 84, readCount: 1900, liked: false, favorited: false, later: false,
    },
    {
      id: 'p30', authorId: 'u_film', createdAt: ago(390), source: 'iPhone 16 Pro',
      text: '用九张图，装下这一年在广州看到的颜色。\n\n早茶的蒸汽、珠江的夜、窗台上的橘猫、雨里的光斑，还有凌晨两点还没关的那盏灯。\n\n#广州周末去哪儿#',
      images: ['assets/demo/canton-night.jpg', 'assets/demo/dimsum.jpg', 'assets/demo/sunset.jpg', 'assets/demo/cat.jpg', 'assets/demo/latte.jpg', 'assets/demo/rain.jpg', 'assets/demo/sprout.jpg', 'assets/demo/city-morning.jpg', 'assets/demo/night-desk.jpg'],
      repostCount: 34, likeCount: 412, readCount: 7300, liked: false, favorited: false, later: false,
    },
  ];

  const comments = {
    p01: [
      { id: 'c0101', authorId: 'u_tech', text: '2013 年那会儿还在用 WinForms 拖控件，现在的小朋友可能都没见过。', createdAt: ago(5), likes: 128 },
      { id: 'c0102', authorId: 'u_azhen', text: '只关心一个问题：新版可以定时发，是不是说明可以半夜蹲早茶攻略？', createdAt: ago(6), likes: 64 },
      { id: 'c0103', authorId: 'u_chen', text: '「copyrihtt」居然还在，笑死，这是最高级的致敬。', createdAt: ago(4), likes: 102 },
      { id: 'c0104', authorId: 'u_cat', text: '蓝鸟重绘得好可爱，想 rua。', createdAt: ago(5), likes: 76 },
      { id: 'c0105', authorId: 'u_coffee', text: '看了下截图，深色模式很舒服。', createdAt: ago(4), likes: 31 },
      { id: 'c0106', authorId: 'u_runner', text: '五个快捷登录位留得好，有内味了。', createdAt: ago(3), likes: 28 },
      { id: 'c0107', authorId: 'u_film', text: '界面比记忆里那个 291×635 的小窗口大气多了。', createdAt: ago(3), likes: 45 },
      { id: 'c0108', authorId: 'u_wenshao', text: '回复 @荔湾阿珍：可以，定时发就是为这个准备的（认真）。', createdAt: ago(4), likes: 52, replyTo: '荔湾阿珍' },
      { id: 'c0109', authorId: 'u_library', text: '从 140 字到 2000 字，一代人的表达欲。', createdAt: ago(2), likes: 37 },
    ],
    p02: [
      { id: 'c0201', authorId: 'u_tech', text: '补充：原版是 ClickOnce 部署的，1.0.0.3，2013 年 6 月。', createdAt: ago(20), likes: 12 },
    ],
    p03: [
      { id: 'c0301', authorId: 'u_cat', text: '虾饺看起来太犯规了。', createdAt: ago(40), likes: 21 },
      { id: 'c0302', authorId: 'u_film', text: '广州人的周末，从一盅两件开始。', createdAt: ago(38), likes: 15 },
      { id: 'c0303', authorId: 'u_chen', text: '看完饿了，这就出门。', createdAt: ago(30), likes: 8 },
      { id: 'c0304', authorId: 'u_wenshao', text: '饮咗啦，等位等了四十分钟。', createdAt: ago(25), likes: 6 },
    ],
    p04: [
      { id: 'c0401', authorId: 'u_azhen', text: '跑不动，可以坐下来看船吗？', createdAt: ago(62), likes: 14 },
      { id: 'c0402', authorId: 'u_runner', text: '回复 @荔湾阿珍：欢迎，桥底还有糖水摊。', createdAt: ago(58), likes: 9, replyTo: '荔湾阿珍' },
      { id: 'c0403', authorId: 'u_film', text: '今天的晚霞确实绝。', createdAt: ago(50), likes: 7 },
    ],
    p05: [
      { id: 'c0501', authorId: 'u_azhen', text: '我家那只今天睡了 20 个小时，看来是工作日。', createdAt: ago(95), likes: 33 },
      { id: 'c0502', authorId: 'u_wenshao', text: '橘座：请勿打扰，正在光合作用。', createdAt: ago(90), likes: 41 },
      { id: 'c0503', authorId: 'u_coffee', text: '同款窗台，可惜猫是别人的。', createdAt: ago(88), likes: 12 },
      { id: 'c0504', authorId: 'u_tech', text: '建议出个猫猫日程表。', createdAt: ago(80), likes: 9 },
    ],
    p06: [
      { id: 'c0601', authorId: 'u_tech', text: '橙蓝键帽好看，哪家买的？', createdAt: ago(120), likes: 6 },
      { id: 'c0602', authorId: 'u_coffee', text: '回复 @微博科技君：自己拼的，键帽比键盘贵。', createdAt: ago(118), likes: 11, replyTo: '微博科技君' },
    ],
    p07: [
      { id: 'c0701', authorId: 'u_library', text: '温馨提示：周末人多，建议上午来。', createdAt: ago(145), likes: 5 },
      { id: 'c0702', authorId: 'u_film', text: '窗外那棵树太有氛围了。', createdAt: ago(140), likes: 4 },
    ],
    p08: [
      { id: 'c0801', authorId: 'u_runner', text: '收到，傍晚跑步正好。', createdAt: ago(175), likes: 3 },
    ],
    p09: [
      { id: 'c0901', authorId: 'u_cat', text: '这张可以当壁纸了。', createdAt: ago(196), likes: 17 },
      { id: 'c0902', authorId: 'u_wenshao', text: '2013 年主界面用的也是水滴背景，看到这张好亲切。', createdAt: ago(190), likes: 25 },
    ],
    p10: [
      { id: 'c1001', authorId: 'u_wenshao', text: '那个「定时发」的代码其实只写了一半，时间匹配上了才发。', createdAt: ago(225), likes: 19 },
      { id: 'c1002', authorId: 'u_chen', text: '回复 @文少：哈哈哈哈，我这边至少加了队列。', createdAt: ago(220), likes: 8, replyTo: '文少' },
      { id: 'c1003', authorId: 'u_coffee', text: '一个人做产品，加油。', createdAt: ago(210), likes: 10 },
    ],
    p11: [
      { id: 'c1101', authorId: 'u_film', text: '30 秒不够看，建议出个完整版。', createdAt: ago(260), likes: 12 },
      { id: 'c1102', authorId: 'u_runner', text: '船上风很大，手机差点飞出去。', createdAt: ago(255), likes: 8 },
    ],
    p12: [
      { id: 'c1201', authorId: 'u_tech', text: '五个位子，一个都不能少。', createdAt: ago(290), likes: 22 },
      { id: 'c1202', authorId: 'u_wenshao', text: '对，虽然现在可能凑不齐五个人了。', createdAt: ago(285), likes: 16 },
      { id: 'c1203', authorId: 'u_azhen', text: '当年我还借过你电脑测试呢（并没有）。', createdAt: ago(280), likes: 9 },
    ],
    p13: [
      { id: 'c1301', authorId: 'u_chen', text: '收藏了，正好在折腾授权。', createdAt: ago(320), likes: 5 },
    ],
    p14: [
      { id: 'c1401', authorId: 'u_cat', text: '双皮奶党报到。', createdAt: ago(350), likes: 13 },
      { id: 'c1402', authorId: 'u_azhen', text: '回复 @猫舍值班员：识货。', createdAt: ago(345), likes: 6, replyTo: '猫舍值班员' },
    ],
    p15: [
      { id: 'c1501', authorId: 'u_chen', text: '植物都这么努力，我还有什么理由。', createdAt: ago(410), likes: 9 },
      { id: 'c1502', authorId: 'u_library', text: '看见生命的力量。', createdAt: ago(400), likes: 7 },
    ],
    p16: [
      { id: 'c1601', authorId: 'u_weather', text: '今早的能见度确实很好。', createdAt: ago(470), likes: 6 },
      { id: 'c1602', authorId: 'u_runner', text: '这个点我在那条江边跑步。', createdAt: ago(460), likes: 5 },
    ],
    p17: [
      { id: 'c1701', authorId: 'u_wenshao', text: '欢迎回来，老朋友。', createdAt: ago(530), likes: 28 },
    ],
    p18: [
      { id: 'c1801', authorId: 'u_coffee', text: '收到，四个状态一个没少，很可以。', createdAt: ago(590), likes: 8 },
    ],
    p19: [
      { id: 'c1901', authorId: 'u_cat', text: '第三杯，今晚不用睡了。', createdAt: ago(650), likes: 11 },
    ],
    p21: [
      { id: 'c2101', authorId: 'u_coffee', text: '橙蓝配色是程序员统一审美了吗。', createdAt: ago(830), likes: 15 },
      { id: 'c2102', authorId: 'u_tech', text: '回复 @代码与咖啡：是的。', createdAt: ago(825), likes: 9, replyTo: '代码与咖啡' },
    ],
    p23: [
      { id: 'c2301', authorId: 'u_film', text: '晚安。', createdAt: ago(1190), likes: 4 },
    ],
    p25: [
      { id: 'c2501', authorId: 'u_tech', text: '600 KB 的浪漫。', createdAt: ago(1790), likes: 33 },
      { id: 'c2502', authorId: 'u_coffee', text: '「想做好的事情没变」这句好戳。', createdAt: ago(1780), likes: 26 },
      { id: 'c2503', authorId: 'u_chen', text: '体积大了几百倍，初心还是那点。', createdAt: ago(1770), likes: 18 },
      { id: 'c2504', authorId: 'u_wenshao', text: '回复 @代码与咖啡：谢谢，先让它能用，再谈别的。', createdAt: ago(1760), likes: 12, replyTo: '代码与咖啡' },
    ],
    p26: [
      { id: 'c2601', authorId: 'u_azhen', text: '毛多（×）能吃（√）。', createdAt: ago(2030), likes: 21 },
    ],
    p29: [
      { id: 'c2901', authorId: 'u_wenshao', text: '胖一点才显得有福气。饮茶我请。', createdAt: ago(150), likes: 15 },
    ],
    p30: [
      { id: 'c3001', authorId: 'u_azhen', text: '九宫格中间那张虾饺，一看就是现蒸的。', createdAt: ago(380), likes: 19 },
      { id: 'c3002', authorId: 'u_film', text: '回复 @荔湾阿珍：早茶那家排了四十分钟队，值。', createdAt: ago(376), likes: 7, replyTo: '荔湾阿珍' },
      { id: 'c3003', authorId: 'u_wenshao', text: '九宫格终于在新版里用上了，好看。', createdAt: ago(360), likes: 12 },
    ],
  };
  for (const list of Object.values(comments)) {
    for (const c of list) { c.likedByMe = c.likedByMe || false; c.likes = c.likes || 0; }
  }

  // 通知（@、评论、赞、关注）
  const notifications = [
    { id: 'n1', type: 'at', userId: 'u_azhen', text: '在微博中 @了 你：你那个新客户端装上了，左边那只蓝鸟好像胖了一圈，好得意。', postId: 'p29', createdAt: ago(28), read: false },
    { id: 'n2', type: 'comment', userId: 'u_tech', text: '评论了你的微博：2013 年那会儿还在用 WinForms 拖控件，现在的小朋友可能都没见过。', postId: 'p01', createdAt: ago(12), read: false },
    { id: 'n3', type: 'like', userId: 'u_chen', text: '赞了你的微博：#桌面微博重制版# 十三年后，我把 2013 年写的「桌面微博」重新做了一遍。', postId: 'p01', createdAt: ago(18), read: false },
    { id: 'n4', type: 'comment', userId: 'u_cat', text: '评论了你的微博：蓝鸟重绘得好可爱，想 rua。', postId: 'p01', createdAt: ago(4), read: true },
    { id: 'n5', type: 'follow', userId: 'u_library', text: '关注了你。', postId: null, createdAt: ago(300), read: true },
    { id: 'n6', type: 'at', userId: 'u_coffee', text: '@了 你：你上次问的托盘菜单，新版保留了吗？', postId: 'p18', createdAt: ago(620), read: true },
    { id: 'n7', type: 'like', userId: 'u_runner', text: '赞了你的微博：翻出 2013 年那个压缩包，配置里还留着五个快捷登录位。', postId: 'p12', createdAt: ago(290), read: true },
  ];

  const trends = [
    { rank: 1, tag: '#桌面微博重制版#', kind: '沸', reads: '128.6万', desc: '十三年后，那只蓝色小鸟又飞回桌面了' },
    { rank: 2, tag: '#广州早茶到底有多卷#', kind: '热', reads: '98.2万', desc: '一盅两件，周末早起的唯一动力' },
    { rank: 3, tag: '#2013年的互联网记忆#', kind: '新', reads: '76.4万', desc: '那年你在用什么刷微博？' },
    { rank: 4, tag: '#当代人的桌面搭子#', kind: '热', reads: '64.1万', desc: '晒晒你的工位和那杯续命咖啡' },
    { rank: 5, tag: '#珠江边的日落#', kind: '', reads: '52.8万', desc: '橘子汽水味的江面，有人在跑步' },
    { rank: 6, tag: '#猫咪的一百种睡姿#', kind: '', reads: '41.3万', desc: '橘座今日份营业：窗台光合作用' },
    { rank: 7, tag: '#广州周末去哪儿#', kind: '', reads: '33.7万', desc: '图书馆、江边与山脚下的风' },
    { rank: 8, tag: '#程序员的手写浪漫#', kind: '热', reads: '28.9万', desc: '橙蓝键帽与 600 KB 的旧代码' },
    { rank: 9, tag: '#咖啡续命指南#', kind: '', reads: '21.5万', desc: '今晚第三杯，不建议模仿' },
    { rank: 10, tag: '#电子木鱼上线#', kind: '', reads: '18.2万', desc: '敲一下，功德 +1' },
  ];

  const drafts = [
    {
      id: 'd1',
      text: '把旧版登录窗口的云朵和嫩芽，也搬进了新版。改天写一篇《从 WinForms 到 Electron：一个 2013 年桌面客户端的重制手记》。',
      images: [], createdAt: ago(140), updatedAt: ago(125),
    },
  ];

  const scheduled = [
    {
      id: 's1',
      text: '早上好。桌面微博 v2.0 正式版已就位：发微博、刷关注、看热搜、定时发布，还有那只蓝色的老朋友。\n\n#桌面微博重制版#',
      images: [], scheduledAt: nextDayAt(8, 0).toISOString(), createdAt: ago(60),
    },
  ];

  return {
    users,
    meId: DEMO_ME_ID,
    posts,
    comments,
    notifications,
    trends,
    trendsUpdatedAt: new Date(now).toISOString(),
    drafts,
    scheduled,
    meta: { seededAt: new Date(now).toISOString(), version: 2, isDemo: true },
  };
}