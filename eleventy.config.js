module.exports = function (eleventyConfig) {
  eleventyConfig.addPassthroughCopy("src/admin");
  eleventyConfig.addPassthroughCopy("src/assets");

  return {
    pathPrefix: "/CapM/",
    dir: {
      input: "src",
      output: "_site"
    }
  };
};
