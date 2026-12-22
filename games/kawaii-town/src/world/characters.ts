/** Noms des douze personnages du pack Mini Characters, dans l'ordre du pack. */
export const CHARACTER_NAMES = ["Aiko", "Mei", "Sora", "Rin", "Emi", "Nana", "Haruto", "Kenji", "Taro", "Riku", "Sho", "Daichi"] as const;

export const STARTING_CHARACTERS = [0, 6];

/** Prix en boutique des personnages à débloquer. */
export const CHARACTER_PRICES: Record<number, number> = { 1: 600, 7: 600, 2: 900, 8: 900, 3: 1200, 9: 1200, 4: 1500, 10: 1500, 5: 2000, 11: 2000 };
