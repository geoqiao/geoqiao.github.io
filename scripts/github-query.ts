export async function githubQuery(query: string, variables: object) {
  const token = process.env.GITHUB_TOKEN;
  if (!token) throw new Error("Expected GITHUB_TOKEN with discussions:read");
  const response = await fetch("https://api.github.com/graphql", {
    method: "POST",
    signal: AbortSignal.timeout(30000),
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables }),
  });
  if (!response.ok) throw new Error("Discussion lookup failed: " + response.status);
  const { data, errors } = await response.json();
  if (errors) throw new Error(JSON.stringify(errors));
  return data;
}
