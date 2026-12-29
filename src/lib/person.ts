import { absolute, site } from "./config";

export const person = {
  "@id": absolute("/#person"),
  "@type": "Person",
  name: site.author,
  alternateName: "geoqiao",
  jobTitle: "Post-loan strategy analyst",
  knowsAbout: ["AI agent workflows", "Risk analytics", "Open-source developer tools"],
  url: absolute("/about/"),
};

export const personRef = { "@id": person["@id"] };

export const personProfile = {
  ...person,
  image: site.profile.avatar ? absolute(site.profile.avatar) : undefined,
  sameAs: [
    ...site.profile.links
      .filter(({ name }) => name === "GitHub" || name === "Twitter/X")
      .map(({ url }) => url),
    "https://www.npmjs.com/~geoqiao",
    "https://md2xarticle.com",
    "https://boji-club.geoqiao.me",
    "https://pixelstand.geoqiao.me",
  ],
};
