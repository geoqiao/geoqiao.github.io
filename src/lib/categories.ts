// The migration snapshot uses Discussion numbers, never the original Issue numbers.
export const categories = [
  { key: "ai", name: "AI", numbers: [193, 192, 191, 190, 189, 188, 186, 185, 184, 183, 182, 181, 180, 179, 178, 177, 175, 144, 172] },
  { key: "code-data", name: "Code & Data", numbers: [171, 170, 169, 168, 167, 166, 165, 149, 145, 161, 160, 158, 151, 150] },
  { key: "tools", name: "Tools", numbers: [176, 148, 164, 163, 162, 159, 157, 156, 146] },
  { key: "life", name: "Life", numbers: [194, 187, 174, 173, 147, 155, 154, 153, 152] },
];

export type Category = typeof categories[number];

export function categoryOf(number: number | undefined, labels: string[] = []): Category | undefined {
  const keys = labels.map(label => label.trim().toLowerCase()).filter(label => label.startsWith("cat:"));
  if (!keys.length) return categories.find(group => number && group.numbers.includes(number));
  const match = categories.find(group => keys[0] === "cat:" + group.key);
  if (!match || keys.length !== 1) throw new Error(`Invalid category for #${number}: ${keys.join(", ")}`);
  return match;
}

export function categoryPath(group: Category) {
  return "/blog/#category=" + group.key;
}
