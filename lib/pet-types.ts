export const PET_MOTIONS = ["walk", "hop", "float"] as const;
export type PetMotion = typeof PET_MOTIONS[number];
export type CustomPet = { id: number; name: string; size: number; motion: PetMotion; updatedAt: number };

export const petImageUrl = (pet: CustomPet) => `/api/pets/${pet.id}?v=${pet.updatedAt}`;
