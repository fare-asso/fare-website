import { defineConfig } from "oxfmt"

export default defineConfig({
    // Requires the @astrojs/compiler-rs devDependency at runtime.
    astro: true,
    printWidth: 80,
    tabWidth: 4,
    useTabs: false,
    endOfLine: "lf",
    semi: false,
    singleQuote: false,
    jsxSingleQuote: false,
    quoteProps: "as-needed",
    trailingComma: "none",
    arrowParens: "always",
    bracketSpacing: true,
    bracketSameLine: false,
    singleAttributePerLine: false,
    insertFinalNewline: true,
    sortImports: true,
    sortTailwindcss: { functions: ["cn", "twMerge", "cva"] },
    sortPackageJson: true,
    ignorePatterns: ["**/next-env.d.ts", "**/migrations/**"]
})
