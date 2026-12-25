module.exports = function (eleventyConfig) {
  eleventyConfig.addPassthroughCopy("src/admin");
  eleventyConfig.addPassthroughCopy("src/assets");

  // Count words in rendered HTML, at about 200 words per minute.
  eleventyConfig.addFilter("readTime", function (content) {
    var text = String(content || "").replace(/<[^>]*>/g, " ");
    var words = text.trim().split(/\s+/).filter(Boolean).length;
    return Math.max(1, Math.round(words / 200));
  });

  eleventyConfig.addFilter("shortDate", function (value) {
    var date = value instanceof Date ? value : new Date(value);
    if (isNaN(date.getTime())) return "";
    return date.toLocaleDateString("en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "UTC"
    });
  });

  eleventyConfig.addFilter("isoDate", function (value) {
    var date = value instanceof Date ? value : new Date(value);
    if (isNaN(date.getTime())) return "";
    return date.toISOString().slice(0, 10);
  });

  return {
    pathPrefix: "/CapM/",
    dir: {
      input: "src",
      output: "_site"
    }
  };
};
