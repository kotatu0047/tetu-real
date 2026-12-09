/** 東武東上線（池袋〜寄居）— 区間分割の目次。グラフは sections/* に順次追加 */
export const tojoLineMeta = {
  id: 'tobu-tojo',
  name: '東武東上線',
  nameEn: 'Tobu Tojo Line',
  terminals: { north: 'ikebukuro', south: 'yorii' },
  /** 配線図 digitize の進捗管理用（未実装区間は false） */
  sections: [
    { id: 'ikebukuro', name: '池袋駅構内', ready: false },
    { id: 'kita-ikebukuro-tokiwadai', name: '北池袋〜ときわ台', ready: false },
    { id: 'tokiwadai-kamiitabashi', name: 'ときわ台〜上板橋', ready: true },
    { id: 'wakoshi', name: '和光市（副都心線接続・4線）', ready: false },
    { id: 'kawagoeshi-depot', name: '川越市検車区', ready: false },
    { id: 'shinrinkoen-depot', name: '森林公園検修区', ready: false },
    { id: 'sakado-ogose', name: '坂戸〜小川町（越生支線分岐）', ready: false },
    { id: 'yorii', name: '寄居（秩父鉄道・八高接続）', ready: false },
  ],
} as const;
