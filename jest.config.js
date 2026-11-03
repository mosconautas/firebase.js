/** @type {import('jest').Config} */
module.exports = {
	rootDir: process.cwd(),
	resetMocks: true,
	clearMocks: true,
	transform: {
		"^.+\\.tsx?$": "@swc/jest",
		"node_modules[\\\\/]@mosconautas[\\\\/].+\\.js$": "@swc/jest",
	},
	testPathIgnorePatterns: ["/node_modules/", "/dist/"],
	transformIgnorePatterns: ['/node_modules/(?!@mosconautas)'],
	coveragePathIgnorePatterns: ["/node_modules/", "/dist/", "/coverage/", "/factories/", "/mocks/"],
};
