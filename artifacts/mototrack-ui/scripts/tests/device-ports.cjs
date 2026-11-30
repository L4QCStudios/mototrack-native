// Device-only boundaries: don't load fonts or vibrate hardware in a DOM test.
const React = require("react");
exports.Feather = ({ name }) => React.createElement("span", { "data-icon": name });
exports.ImpactFeedbackStyle = { Light: "light", Heavy: "heavy" };
exports.NotificationFeedbackType = { Success: "success", Error: "error" };
exports.impactAsync = exports.selectionAsync = exports.notificationAsync = async () => {};
