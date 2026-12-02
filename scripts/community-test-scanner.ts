// Imported only by the isolated regression-test build, never the app build.
// Existing fixture suites exercise real publication/permission logic without
// charging AI credits or transmitting their generated content to a provider.
import { setTestCommunityScanner } from "../artifacts/api-server/src/lib/community-screening";
setTestCommunityScanner(async () => ({ allowed: true, category: "clear" }), { legacyFixtures: true });
