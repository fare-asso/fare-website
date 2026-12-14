/**
 * @type {import('bundlewatch').BundlewatchConfig}
 */
export default {
    files: [
        // Catch-alls
        { path: "./dist/client/_astro/*.js", maxSize: "15kB" },
        { path: "./dist/client/_astro/*.css", maxSize: "5kB" },

        // Biggest JS chunks
        { path: "./dist/client/_astro/client.*.js", maxSize: "70kB" },
        { path: "./dist/client/_astro/page.*.js", maxSize: "61kB" },
        { path: "./dist/client/_astro/out.*.js", maxSize: "50kB" },
        { path: "./dist/client/_astro/filepond.*.js", maxSize: "49kB" },
        { path: "./dist/client/_astro/calendar.*.js", maxSize: "19kB" },
        { path: "./dist/client/_astro/api.*.js", maxSize: "17kB" },
        { path: "./dist/client/_astro/calendarPage.*.js", maxSize: "16kB" },
        { path: "./dist/client/_astro/sortable.esm.*.js", maxSize: "16kB" },
        { path: "./dist/client/_astro/formSuccess.*.js", maxSize: "16kB" },

        // Biggest CSS files.
        { path: "./dist/client/_astro/Public.*.css", maxSize: "24kB" },
        { path: "./dist/client/_astro/Base.*.css", maxSize: "22kB" }
    ]
}
