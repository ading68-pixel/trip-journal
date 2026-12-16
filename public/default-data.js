window.TRAVEL_DEFAULTS = {
  CATEGORIES: {
    sight: { key: 'sight', label: '景点', icon: '🏛', cls: 'cat-sight' },
    food: { key: 'food', label: '美食', icon: '🍜', cls: 'cat-food' },
    transport: { key: 'transport', label: '交通', icon: '🚆', cls: 'cat-transport' },
    stay: { key: 'stay', label: '住宿', icon: '🏨', cls: 'cat-stay' },
    activity: { key: 'activity', label: '体验', icon: '✨', cls: 'cat-activity' },
    other: { key: 'other', label: '备忘', icon: '📝', cls: 'cat-other' }
  },

  STATUSES: {
    planned: { key: 'planned', label: '计划中', next: 'booked' },
    booked: { key: 'booked', label: '已预订', next: 'done' },
    done: { key: 'done', label: '已打卡', next: 'planned' }
  },

  THEMES: [
    { key: 'theme-kyoto', label: '暖日京都', swatch: 'linear-gradient(135deg, #C86042, #EAB27E)' },
    { key: 'theme-okinawa', label: '海风冲绳', swatch: 'linear-gradient(135deg, #2F768C, #87C3B7)' },
    { key: 'theme-sichuan', label: '山野川西', swatch: 'linear-gradient(135deg, #3D6B59, #9AB89B)' },
    { key: 'theme-altay', label: '晚霞阿勒泰', swatch: 'linear-gradient(135deg, #7A506D, #E0A272)' },
    { key: 'theme-paris', label: '奶油法式', swatch: 'linear-gradient(135deg, #8F7660, #D7C4AE)' },
    { key: 'theme-hokkaido', label: '初雪北海道', swatch: 'linear-gradient(135deg, #526A85, #ABC0D4)' }
  ],

  createSampleTrip() {
    const now = new Date().toISOString();
    return {
      id: 'kyoto-osaka-demo',
      title: '京都 · 大阪三日慢游手账',
      destination: '日本 · 京都 & 大阪',
      startDate: '2026-05-01',
      endDate: '2026-05-03',
      subtitle: '不赶打卡清单，把清晨的古寺、鸭川的晚风和热腾腾的抹茶都慢慢装进旅途手账里。',
      theme: 'theme-kyoto',
      updatedAt: now,
      updatedBy: '示例手账',
      days: [
        {
          id: 'day-1',
          date: '2026-05-01',
          title: '初见京都 · 东山古街与鸭川暮色',
          summary: '晴 21°C · 建议穿轻便步鞋，提前在手机里备好 ICOCA 交通卡',
          items: [
            {
              id: 'stop-101',
              time: '10:30',
              duration: '约1.5小时',
              category: 'transport',
              title: '关西机场落地 → 乘 HARUKA 特快赴京都',
              location: '关西国际机场站 → JR 京都站',
              transport: 'JR 关西机场特快 HARUKA，直达京都站约 75 分钟',
              detail: '提前买好 HARUKA 电子票，下飞机后在绿色自助机扫码取票',
              cost: 110,
              status: 'booked',
              notes: '坐右侧靠窗位可以看到海景；到达京都站后先去酒店寄存行李。'
            },
            {
              id: 'stop-102',
              time: '12:30',
              duration: '约1小时',
              category: 'stay',
              title: '四条河原町日式精品酒店寄存行李',
              location: '京都市中京区四条河原町周边',
              transport: '京都站乘地铁乌丸线至「四条站」步行 6 分钟',
              detail: '15:00 后正式办理入住，已备注安静高楼层',
              cost: 860,
              status: 'booked',
              notes: '周边超市、药妆店、咖啡馆都很密，晚上散步回来超方便。'
            },
            {
              id: 'stop-103',
              time: '14:30',
              duration: '约3小时',
              category: 'sight',
              title: '清水寺 & 二年坂三年坂慢逛',
              location: '京都市东山区清水1丁目294',
              transport: '乘市巴士 207 路至「清水道」站下车，沿坡步行 10 分钟',
              detail: '门票约 500 日元，现场购票即可',
              cost: 30,
              status: 'planned',
              notes: '推荐路线：清水舞台 → 音羽瀑布 → 三年坂 → 二年坂 → 八坂塔。\n顺路在二年坂喝一杯手刷宇治抹茶，避开正门主路拐进小巷拍照超出片！'
            },
            {
              id: 'stop-104',
              time: '18:30',
              duration: '约2小时',
              category: 'food',
              title: '先斗町寿喜烧 & 鸭川纳凉散步',
              location: '京都市中京区先斗町通',
              transport: '从八坂神社步行穿过四条大桥约 12 分钟',
              detail: '已预约 18:30 靠窗位 · 人均约 ¥240',
              cost: 240,
              status: 'booked',
              notes: '晚饭后沿着鸭川河岸吹风散步，看两岸暖黄灯光倒映在水面上。'
            }
          ]
        },
        {
          id: 'day-2',
          date: '2026-05-02',
          title: '岚山竹林清晨 · 宇治抹茶微风',
          summary: '多云转晴 20°C · 早起 1 小时能独享安静的岚山竹林小径',
          items: [
            {
              id: 'stop-201',
              time: '08:30',
              duration: '约2.5小时',
              category: 'sight',
              title: '岚山渡月桥 & 嵯峨野竹林小径',
              location: '京都市右京区嵯峨天龙寺',
              transport: '阪急京都线至「桂站」换乘岚山线直达，约 25 分钟',
              detail: '天龙寺曹源池庭园值得一逛，9 点前竹林光线最柔和',
              cost: 40,
              status: 'planned',
              notes: '在渡月桥旁的 % Arabica 买杯热拿铁，坐在桂川边发呆半小时。'
            },
            {
              id: 'stop-202',
              time: '12:00',
              duration: '约1.5小时',
              category: 'food',
              title: '岚山豆腐怀石简餐',
              location: '岚山大街沿线',
              transport: '天龙寺北门步行 8 分钟',
              detail: '汤豆腐套餐清爽不腻，人均约 ¥130',
              cost: 130,
              status: 'planned',
              notes: '如果排队太长，备选附近的现炸可乐饼和抹茶荞麦面。'
            },
            {
              id: 'stop-203',
              time: '15:00',
              duration: '约2.5小时',
              category: 'activity',
              title: '宇治平等院表参道 & 抹茶甜品巡礼',
              location: '京都府宇治市宇治莲华',
              transport: 'JR 奈良线至「宇治站」，出站步行 8 分钟',
              detail: '中村藤吉总店记得先取号，再逛平等院凤凰堂',
              cost: 95,
              status: 'planned',
              notes: '带两罐焙茶粉和玄米茶作为伴手礼，包装很有手账感！'
            }
          ]
        },
        {
          id: 'day-3',
          date: '2026-05-03',
          title: '大阪烟火气 · 中崎町复古小店与道顿堀',
          summary: '晴 23°C · 留出充足时间买伴手礼，轻松收尾',
          items: [
            {
              id: 'stop-301',
              time: '09:30',
              duration: '约1小时',
              category: 'transport',
              title: '京都退房 → 乘京阪电车前往大阪',
              location: '京都河原町 → 大阪梅田',
              transport: '阪急京都线特急约 43 分钟直达大阪梅田站',
              detail: '梅田站先找大型自助行李柜寄存行李箱',
              cost: 25,
              status: 'planned',
              notes: '退房前检查充电器、护照与房间保险箱。'
            },
            {
              id: 'stop-302',
              time: '11:30',
              duration: '约2.5小时',
              category: 'activity',
              title: '中崎町复古咖啡馆 & 手作杂货散步',
              location: '大阪市北区中崎西',
              transport: '从梅田站步行约 10 分钟即达',
              detail: '老木屋改造的独立书店、古着店与布丁咖啡馆',
              cost: 80,
              status: 'planned',
              notes: '节奏很慢的一片街区，适合买几张明信片现场盖章寄回家。'
            },
            {
              id: 'stop-303',
              time: '16:00',
              duration: '约2.5小时',
              category: 'food',
              title: '心斋桥扫货 & 道顿堀章鱼烧收尾',
              location: '大阪市中央区道顿堀',
              transport: '地铁御堂筋线「梅田」→「难波」约 9 分钟',
              detail: '热乎乎的大阪烧 + 章鱼小丸子，满载而归',
              cost: 160,
              status: 'planned',
              notes: '买完东西直接在难波站坐南海电铁 Rapi:t 38 分钟回关西机场。'
            }
          ]
        }
      ]
    };
  }
};
