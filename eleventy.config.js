import path from "node:path";
import Image from "@11ty/eleventy-img";
import stages from "./src/_data/stages.js";

const stageSlugs = new Set(stages.map((s) => s.slug));

export default function (eleventyConfig) {
  eleventyConfig.addPassthroughCopy("src/assets");
  eleventyConfig.addWatchTarget("src/assets/");
  eleventyConfig.addPassthroughCopy("src/videos");

  // Documents are copied as-is, never processed as pages; adding one rebuilds the list.
  eleventyConfig.addPassthroughCopy("src/documents", { filter: (p) => !p.endsWith(".gitkeep") && !p.endsWith("meta.json") });
  eleventyConfig.ignores.add("src/documents/**");
  eleventyConfig.addWatchTarget("src/documents/");

  // All build-log entries, oldest first. Fails the build if a post names an unknown stage.
  eleventyConfig.addCollection("posts", (api) => {
    const posts = api.getFilteredByGlob("src/posts/*.md").sort((a, b) => a.date - b.date);
    for (const p of posts) {
      const stage = p.data.stage;
      if (!stageSlugs.has(stage)) {
        throw new Error(
          `${p.inputPath}: stage "${stage}" is not defined in src/_data/stages.js ` +
            `(valid: ${[...stageSlugs].join(", ")})`
        );
      }
    }
    return posts;
  });

  eleventyConfig.addFilter("byStage", (posts = [], slug) => posts.filter((p) => p.data.stage === slug));
  eleventyConfig.addFilter("sumCost", (posts = []) =>
    posts.reduce((t, p) => t + (Number(p.data.cost) || 0), 0)
  );
  eleventyConfig.addFilter("stageBySlug", (slug) => stages.find((s) => s.slug === slug));
  eleventyConfig.addFilter("latest", (arr = [], n = 5) => [...arr].reverse().slice(0, n));
  eleventyConfig.addFilter("readableDate", (d) =>
    new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(d)
  );
  eleventyConfig.addFilter("isoDate", (d) => d.toISOString().slice(0, 10));
  eleventyConfig.addFilter("money", (n) =>
    new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", maximumFractionDigits: 0 }).format(n)
  );

  async function picture(src, alt, { sizes, eager = false } = {}) {
    if (alt === undefined) throw new Error(`Missing alt text for image ${src}`);
    const metadata = await Image(path.join("src", src), {
      widths: [400, 800, 1600],
      formats: ["webp", "jpeg"],
      outputDir: "_site/img/",
      urlPath: "/img/",
    });
    return Image.generateHTML(metadata, {
      alt,
      sizes,
      loading: eager ? "eager" : "lazy",
      decoding: "async",
      ...(eager ? { fetchpriority: "high" } : {}),
    });
  }

  // {% image "images/foo.jpg", "Alt text", "Optional caption" %} — paths are relative to src/
  eleventyConfig.addShortcode("image", async function (src, alt, caption) {
    const html = await picture(src, alt, { sizes: "(min-width: 760px) 720px, 100vw" });
    return caption ? `<figure>${html}<figcaption>${caption}</figcaption></figure>` : `<figure>${html}</figure>`;
  });

  // Two photos side by side at equal height (stacked on phones). Captions may be "":
  // {% pair "images/a.jpg", "Alt text A", "Caption A", "images/b.jpg", "Alt text B", "Caption B" %}
  eleventyConfig.addShortcode("pair", async function (srcA, altA, capA, srcB, altB, capB) {
    const figures = await Promise.all([[srcA, altA, capA], [srcB, altB, capB]].map(async ([src, alt, caption]) => {
      const html = await picture(src, alt, { sizes: "(min-width: 760px) 400px, 100vw" });
      const [, w] = html.match(/<img[^>]*\bwidth="(\d+)"/);
      const [, h] = html.match(/<img[^>]*\bheight="(\d+)"/);
      return `<figure style="--ratio: ${(w / h).toFixed(3)}">${html}${caption ? `<figcaption>${caption}</figcaption>` : ""}</figure>`;
    }));
    return `<div class="pair">${figures.join("")}</div>`;
  });

  // Full-width banner image at the top of a page.
  eleventyConfig.addShortcode("hero", async function (src, alt) {
    const html = await picture(src, alt, { sizes: "(min-width: 1000px) 960px, 100vw", eager: true });
    return `<div class="hero-image">${html}</div>`;
  });

  // {% video "videos/foo.mp4", "Description", "Optional caption", "images/poster.jpg" %} — paths relative to src/.
  // The poster is optional; without one the browser shows the video's first frame.
  // Nothing downloads until the reader presses play.
  eleventyConfig.addShortcode("video", async function (src, label, caption, poster) {
    if (label === undefined) throw new Error(`Missing description for video ${src}`);
    let posterAttr = "";
    if (poster) {
      const meta = await Image(path.join("src", poster), {
        widths: [1280], formats: ["jpeg"], outputDir: "_site/img/", urlPath: "/img/",
      });
      posterAttr = ` poster="${meta.jpeg[0].url}"`;
    }
    const url = "/" + src.replace(/^\/+/, "");
    const preload = poster ? "none" : "metadata";
    const video = `<video controls playsinline preload="${preload}"${posterAttr} aria-label="${label}"><source src="${poster ? url : url + "#t=0.1"}" type="video/mp4"><a href="${url}">Download the video</a></video>`;
    return `<figure class="video">${video}${caption ? `<figcaption>${caption}</figcaption>` : ""}</figure>`;
  });

  // Thumbnail grid. Each item links to the full-size JPEG.
  eleventyConfig.addPairedShortcode("gallery", (content) => `<div class="gallery">${content}</div>`);
  eleventyConfig.addShortcode("thumb", async function (src, alt, caption) {
    const html = await picture(src, alt, { sizes: "(min-width: 760px) 240px, 50vw" });
    const full = (await Image(path.join("src", src), {
      widths: [1600], formats: ["jpeg"], outputDir: "_site/img/", urlPath: "/img/",
    })).jpeg[0].url;
    return `<figure><a href="${full}">${html}</a>${caption ? `<figcaption>${caption}</figcaption>` : ""}</figure>`;
  });

  return {
    dir: { input: "src", output: "_site", includes: "_includes", data: "_data" },
    markdownTemplateEngine: "njk",
    htmlTemplateEngine: "njk",
  };
}
