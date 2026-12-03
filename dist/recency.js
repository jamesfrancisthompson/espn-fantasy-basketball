export const halfLifeDays = 30;
export const halfLifeOptions = [7, 15, 30, 45, 60, 90];

export function gameWeight(day, asOf, halfLife) {
  const age = (Date.parse(asOf) - Date.parse(day)) / 86400000;
  return 2 ** (-age / halfLife);
}
