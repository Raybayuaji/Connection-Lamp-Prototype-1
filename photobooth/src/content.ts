/** All the jokes live here. Indonesian first, English underneath. */
export interface Bilingual {
  id: string;
  en: string;
}

export interface Product extends Bilingual {
  /** Unit price in rupiah. */
  price: number;
}

export const PRODUCTS: readonly Product[] = [
  { id: 'Senyum terpaksa', en: 'Forced smile', price: 4500 },
  { id: 'Gaya dua jari', en: 'Default peace sign', price: 2000 },
  { id: 'OTW (masih mandi)', en: 'On my way (in the shower)', price: 15000 },
  { id: 'Janji pulang jam 9', en: 'Promise to leave by nine', price: 9000 },
  { id: 'Nasi kotak kedua', en: 'Second rice box', price: 25000 },
  { id: 'Kerupuk eceran', en: 'Crackers, sold loose', price: 1000 },
  { id: 'Sandal tertukar', en: "Somebody else's sandals", price: 35000 },
  { id: 'Joget setengah hati', en: 'Half-hearted dancing', price: 7500 },
  { id: 'Karaoke fals', en: 'Off-key karaoke', price: 12000 },
  { id: 'Ngobrol di parkiran', en: 'One-hour goodbye, car park', price: 5000 },
  { id: 'Password Wi-Fi', en: "Host's Wi-Fi password", price: 10000 },
  { id: 'Duduk depan kipas', en: 'Seat in front of the fan', price: 20000 },
  { id: 'Kantong plastik', en: 'Plastic bag', price: 200 },
  { id: 'Sekalian pulsa, Kak?', en: 'Phone credit with that?', price: 11500 },
  { id: 'Kucing numpang lewat', en: 'Cat walking through', price: 3000 },
  { id: 'Pura-pura kenal', en: 'Pretending to know you', price: 8000 },
  { id: 'Lupa nama teman', en: "Forgot a friend's name", price: 13500 },
  { id: 'Tepuk tangan telat', en: 'Late applause', price: 1500 },
  { id: 'Kedip pas difoto', en: 'Blinked in the photo', price: 500 },
  { id: 'Kursi dekat colokan', en: 'Seat near a socket', price: 30000 },
  { id: 'Jaket titipan', en: "Holding someone's jacket", price: 6000 },
  { id: 'Baca chat, tak balas', en: 'Read, not replied', price: 2500 },
  { id: 'Es batu (sudah cair)', en: 'Ice cube (melted)', price: 700 },
  { id: 'Bilang "gampang"', en: 'Said "easy", meant "no"', price: 18000 },
];

export const RETAKE_ITEM: Product = {
  id: 'Foto ulang',
  en: '"Last one, I promise"',
  price: 5000,
};

export const DISCOUNTS: readonly Bilingual[] = [
  { id: 'Diskon orang dalam', en: 'Knows-the-host discount' },
  { id: 'Promo tanggal tua', en: 'Day-before-payday promo' },
  { id: 'Potongan rambut', en: 'Haircut (it is a cut)' },
  { id: 'Voucher kedaluwarsa', en: 'Expired voucher, accepted' },
];

export const PAYMENTS: readonly Bilingual[] = [
  { id: 'Muka', en: 'Face' },
  { id: 'Nanti ditransfer', en: 'Will transfer later' },
  { id: 'Patungan', en: 'Split, still unpaid' },
  { id: 'Terima kasih', en: 'Thank you (exact)' },
];

export const CHANGE: readonly Bilingual[] = [
  { id: '2 permen', en: '2 sweets' },
  { id: 'Kenangan', en: 'Memories' },
  { id: 'Didonasikan', en: 'Donated, apparently' },
];

export const CASHIERS: readonly string[] = ['Mbak Kamera', 'Mas Piksel', 'Bu Dither', 'Pak Termal'];

export const FOOTERS: readonly Bilingual[] = [
  {
    id: 'Muka yang sudah difoto tidak dapat ditukar',
    en: 'Faces cannot be exchanged after purchase',
  },
  {
    id: 'Simpan struk ini sebagai bukti pernah keluar rumah',
    en: 'Keep this receipt as proof you left the house',
  },
  {
    id: 'Keluhan? Silakan hubungi cermin terdekat',
    en: 'Complaints? Please contact your nearest mirror',
  },
  {
    id: 'Struk ini tidak bisa direimburse. Sudah dicoba.',
    en: 'Not a reimbursable expense. We tried.',
  },
];

export const POSES: readonly Bilingual[] = [
  { id: 'Senyum KTP', en: 'ID card smile' },
  { id: 'Bos baru masuk', en: 'The boss just walked in' },
  { id: 'THR sudah cair', en: 'The bonus just landed' },
  { id: 'Pura-pura candid', en: 'Fake candid' },
  { id: 'Lihat total tagihan', en: 'You just saw the bill' },
  { id: 'Jangan ketawa', en: 'Do not laugh' },
  { id: 'Foto keluarga resmi', en: 'Formal family portrait' },
  { id: 'Ada cicak di atas', en: 'Gecko on the ceiling' },
  { id: 'Baterai tinggal 1%', en: 'One percent battery' },
  { id: 'Ditanya kapan nikah', en: '"So when is the wedding?"' },
  { id: 'Sampul album band', en: 'Band album cover' },
  { id: 'Lupa matiin kompor', en: 'Did I turn the stove off?' },
];
