/** Images plan: each crop's colour on the original and in the lists (by its place in the list). */
export const CROP_COLOURS = ['#4fc3f7', '#ffd54f', '#81c784', '#f06292', '#ba68c8', '#ff8a65', '#e57373', '#aed581', '#4dd0e1', '#fff176']
export const cropColour = (i: number): string => CROP_COLOURS[((i % CROP_COLOURS.length) + CROP_COLOURS.length) % CROP_COLOURS.length]
