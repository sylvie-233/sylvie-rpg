/** 角色、地图、商店、状态、天气、套装、配方、强化、机关与天赋树英文词条 */
export const EN_LORE_MESSAGES: Record<string, string> = {
  // 角色与地图
  '艾伦': 'Allen',
  '塞琳': 'Selene',
  '加雷斯': 'Gareth',
  '星见者': 'Star Seer',
  '见习剑士': 'Apprentice Swordsman',
  '月之魔导士': 'Lunar Mage',
  '王国骑士': 'Kingdom Knight',
  '星之巫女': 'Star Priestess',
  '简体中文': 'Simplified Chinese',
  '风见村': 'Kazami Village',
  '村长家': 'Elder House',
  '塞琳的家': 'Selene Home',
  '月见道具店': 'Moonview Item Shop',
  '旅人旅店': 'Traveler Inn',
  '清风平原': 'Wind Plains',
  '月影森林': 'Moonforest',
  '幽晶洞窟': 'Glimmering Cavern',
  '星落湖畔': 'Starlit Lakeshore',
  '星见之间': 'Star Seer Sanctum',
  '蚀月遗迹': 'Eclipse Ruins',

  // 伙伴
  '月灵·露娜': 'Luna the Moon Spirit',
  '星见猫': 'Star-Seer Cat',
  '蚀月残灵': 'Eclipse Wisp',
  '星见狐': 'Star-Seer Fox',
  '星纱': 'Starshroud',
  '栖居在月之泪光辉中的小精灵，喜欢停在塞琳的帽檐上。':
    'A little spirit living in the light of the Tears of the Moon. It likes to perch on Selene hat.',
  '曾在星落湖畔迷路的小猫，似乎能看见星轨。':
    'A kitten once lost by the Starlit Lakeshore. It seems able to see the paths of stars.',
  '蚀月守卫消散后留下的一缕微光，安静地跟在队伍身后。':
    'A wisp left behind when the Eclipse Guardian faded. It follows the party quietly.',
  '星光试炼结束后留在湖畔的小狐狸，尾巴上缀着星屑。':
    'A little fox that stayed by the lake after the Trial of Starlight. Stardust clings to its tail.',
  '与村长交谈后加入': 'Joins after speaking with the elder',
  '完成支线「迷路的小猫」后加入': 'Joins after completing the side quest The Lost Kitten',
  '击败蚀月守卫后加入': 'Joins after defeating the Eclipse Guardian',
  '通过星光试炼后加入': 'Joins after passing the Trial of Starlight',
  '月之恩惠': 'Moon Blessing',
  '星见小憩': 'Starlit Repose',
  '残灵微光': 'Fading Wisp',
  '回复全队 15% 最大 HP。': 'Restores 15% of max HP to the party.',
  '回复全队 20% 最大 HP。': 'Restores 20% of max HP to the party.',
  '回复全队 25% 最大 HP。': 'Restores 25% of max HP to the party.',
  '回复全队 30% 最大 HP。': 'Restores 30% of max HP to the party.',

  // 商店
  '旅行者的珍藏': 'Traveler Treasures',
  '铁匠铺': 'Blacksmith',
  '集市摊位': 'Market Stall',

  // 装备套装
  '骑士誓约': 'Knight Oath',
  '月织秘仪': 'Moonweave Rite',
  '星辉秘仪': 'Starlit Rite',
  '蚀月遗辉': 'Eclipse Regalia',
  '骑士长枪、骑士铠甲与守护之戒组成的守护套装。':
    'A guardian set of Knight Lance, Knight Plate, and Guardian Ring.',
  '月影杖、月华法袍与魔力护符共鸣的魔导套装。':
    'A mage set resonating with Moonstaff, Moonlight Robe, and Mana Amulet.',
  '星辉坠饰、晶石杖与月华法袍共鸣的星之秘仪。':
    'A starlit rite resonating with Star Pendant, Crystal Staff, and Moonlight Robe.',
  '星辉剑与蚀月铠残留的蚀月之力。':
    'The lingering eclipse power of the Starlight Blade and Eclipse Armor.',
  '守护誓约': 'Guardian Oath',
  '不破之盾': 'Unbroken Shield',
  '月辉': 'Moonglow',
  '秘仪': 'Rite',
  '秘仪圆满': 'Rite Fulfilled',
  '星辉': 'Starlight',
  '蚀月共鸣': 'Eclipse Resonance',

  // 状态
  '中毒': 'Poison',
  '再生': 'Regeneration',
  '沉默': 'Silence',
  '麻痹': 'Paralysis',
  '防御下降': 'Defense Down',
  '攻击提升': 'Attack Up',
  '攻击力提升 25%。': 'Attack increased by 25%.',
  '防御力降低 25%。': 'Defense reduced by 25%.',
  '无法使用技能。': 'Cannot use skills.',
  '无法行动。': 'Cannot act.',
  '每回合恢复少量 HP。': 'Recovers a small amount of HP each round.',
  '每回合损失少量 HP。': 'Loses a small amount of HP each round.',

  // 天气
  '晴朗': 'Clear',
  '细雨': 'Drizzle',
  '薄雾': 'Mist',
  '落雪': 'Snow',
  '雷雨': 'Thunderstorm',
  '月光清澈，视野良好。': 'The moonlight is clear, and visibility is good.',
  '细雨打湿了道路，魔物更容易靠近。': 'Drizzle dampens the road, making it easier for monsters to approach.',
  '雾气笼罩着原野，能见度下降。': 'Mist blankets the fields and reduces visibility.',
  '细雪落在肩头，脚步声变得清晰。': 'Fine snow settles on your shoulders, making every footstep clear.',
  '雷声在云层深处滚动，魔物蠢蠢欲动。':
    'Thunder rolls deep in the clouds, and monsters grow restless.',

  // 配方
  '道具': 'Items',
  '药剂': 'Medicine',
  '将两份药草熬煮成回复药。': 'Boil two Herbs into a Potion.',
  '用药草和月见草调制的解毒药。': 'An antidote brewed from Herb and Moonwort.',
  '以晶石碎片为引，提炼恢复 MP 的魔力药。':
    'Use a Crystal Shard as a catalyst to refine an MP-restoring Ether.',
  '把铁矿石磨成粉末，填入易燃药剂中。':
    'Grind iron ore into powder and pack it into a flammable flask.',
  '击败森林守护者后解锁': 'Unlocks after defeating the Forest Guardian',
  '队长达到 Lv.2 后解锁': 'Unlocks when the leader reaches Lv.2',
  '队长达到 Lv.4 后解锁': 'Unlocks when the leader reaches Lv.4',

  // 强化
  '铁剑锻造': 'Iron Sword Forging',
  '银刃精炼': 'Silver Blade Refinement',
  '炎刃附魔': 'Flame Blade Enchantment',
  '月杖镶嵌': 'Moonstaff Inlay',
  '晶杖共鸣': 'Crystal Staff Resonance',
  '铁甲加固': 'Iron Armor Reinforcement',
  '骑士甲重铸': 'Knight Plate Reforging',
  '以铁矿石加固木剑，重铸为可靠的长剑。':
    'Reinforce a Wooden Sword with iron ore and reforge it into a reliable longsword.',
  '用古旧银币提炼银纹，将铁剑升级为银剑。':
    'Refine silver patterns from an Ancient Silver Coin to upgrade an Iron Sword into a Silver Sword.',
  '以晶石碎片引导火焰，为银剑附上不灭之炎。':
    'Use a Crystal Shard to channel flame and enchant a Silver Sword with undying fire.',
  '在橡木杖头镶嵌月见草结晶，制成月影杖。':
    'Set Moonwort crystal into an Oak Staff to create a Moonstaff.',
  '以晶石碎片与月影杖共鸣，凝成晶石杖。':
    'Resonate a Crystal Shard with a Moonstaff to form a Crystal Staff.',
  '在皮甲内侧补上铁片，提升防护能力。':
    'Add iron plates inside Leather Armor to improve its protection.',
  '以大量铁矿石重铸甲身，制成骑士板甲。':
    'Reforge armor plating with a large amount of iron ore to create Knight Plate.',

  // 机关
  '月蚀符文': 'Eclipse Rune',
  '日': 'Sun',
  '月': 'Moon',
  '星': 'Star',
  '三枚符文需要按照月相同时点亮。':
    'The three runes must be lit together according to the lunar phase.',
  '日、月、星三枚符文同时亮起，遗迹深处传来机关转动的声音。':
    'The sun, moon, and star runes light at once. Deep in the ruins, a mechanism turns.',

  // 天赋树
  '剑士天赋': 'Swordsman Talents',
  '魔导天赋': 'Mage Talents',
  '骑士天赋': 'Knight Talents',
  '剑术精通': 'Sword Mastery',
  '强化剑术、体魄与范围剑技。':
    'Improve swordplay, physique, and area sword techniques.',
  '每级攻击 +2。': 'Attack +2 per rank.',
  '不屈体魄': 'Unyielding Body',
  '每级最大 HP +12。': 'Max HP +12 per rank.',
  '旋风剑技': 'Whirlwind Swordplay',
  '提前习得「旋风斩」。': 'Learn Whirlwind Slash early.',
  '奥术研习': 'Arcane Study',
  '强化魔力、法力与冰霜魔法。':
    'Improve magic, mana, and frost spells.',
  '每级魔力 +3。': 'Magic +3 per rank.',
  '魔力回流': 'Mana Reflux',
  '每级最大 MP +8。': 'Max MP +8 per rank.',
  '冰霜亲和': 'Frost Affinity',
  '习得「冰霜术」，并提升 2 点精神。':
    'Learn Frost and gain 2 Spirit.',
  '神圣誓约': 'Holy Oath',
  '强化防御、生命与神圣枪术。':
    'Improve defense, vitality, and holy lance techniques.',
  '每级防御 +2、最大 HP +6。': 'Defense +2 and Max HP +6 per rank.',
  '钢铁体魄': 'Steel Body',
  '每级防御 +3。': 'Defense +3 per rank.',
  '盾墙': 'Shield Wall',
  '提前习得「圣枪」，并提升 2 点防御。':
    'Learn Holy Lance early and gain 2 Defense.',
  '“无论下一次月亮缺角是什么时候，我都会和你一起把它补回来。”':
    '"No matter when the moon is next wounded, I will help you mend it."',
  '困难': 'Hard',
  '标准': 'Normal',
  '故事': 'Story',
  '推荐难度，敌人数值与奖励保持基准。':
    'Recommended. Enemy stats and rewards remain at baseline.',
  '敌人更弱，适合专注剧情与探索。':
    'Enemies are weaker. Best for focusing on story and exploration.',
  '敌人更强，金币奖励略高。':
    'Enemies are stronger, with slightly higher gold rewards.',
  '旅程开始了。先与村长交谈吧。':
    'The journey begins. Speak with the elder first.',
  '塞琳站在艾伦身旁，法杖尖端仍残留着星见石的微光。':
    'Selene stands beside Allen, a faint light from the Star Seer Stone still lingering at the tip of her staff.',
  '夜风吹过广场，两道影子在月光下并肩而立。':
    'Night wind crosses the square as two shadows stand side by side under the moon.',
  '感谢游玩《月影物语》。': 'Thank you for playing Moonlit Tale.',
  '星之回响化作星光散去，星见者留下了最后的祝福。':
    'The Echo of Stars scatters into starlight, leaving the Star Seer final blessing behind.',
  '晶石魔像苏醒了！': 'The Crystal Golem awakens!',
  '月之泪 · 双月之约': 'Tears of the Moon · Covenant of Twin Moons',
  '月之泪 · 完': 'Tears of the Moon · Fin',
  '月之泪恢复了光芒。回风见村向村长报告吧。':
    'The Tears of the Moon shines again. Return to Kazami Village and report to the elder.',
  '月之泪重新亮起，柔和的光辉洒满风见村。':
    'The Tears of the Moon shines once more, bathing Kazami Village in gentle light.',
  '月影回响从遗迹深处浮现，回应了你们的挑战。':
    'The Echo of Moonlight rises from the depths of the ruins and answers your challenge.',
  '月影回响消散了。月影祭司向你们微微颔首。':
    'The Echo of Moonlight fades. The Moon Priestess gives you a slight nod.',
  '月影物语': 'Moonlit Tale',
  '森林守护者挡住了去路！': 'The Forest Guardian blocks the way!',
  '森林的结界恢复了平静，清风平原上的旅人又能安心赶路。':
    'The forest barrier is calm again, and travelers can cross Wind Plains in peace.',
  '湖面亮起星图，星之回响回应了试炼。':
    'A star chart lights across the lake as the Echo of Stars answers the trial.',
  '艾伦与同伴们站在广场的水井旁，望着夜空中明亮的月亮。':
    'Allen and his companions stand by the well in the square, gazing at the bright moon.',
  '获得了「古老钥匙」！通往幽晶洞窟的道路打开了。':
    'Obtained the Ancient Key! The road to the Glimmering Cavern is open.',
  '蚀月守卫从星图下抬起了剑。': 'The Eclipse Guardian raises its blade beneath the star chart.',
  '蚀月守卫倒下了，裂痕正在闭合。回风见村向村长报告吧。':
    'The Eclipse Guardian falls, and the rift begins to close. Return to Kazami Village and report to the elder.',
  '这段旅程会被村民们传唱很久，很久。':
    'The villagers will sing of this journey for a long, long time.',
};
