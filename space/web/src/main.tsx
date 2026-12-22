import "@fontsource/saira-semi-condensed/latin-400.css";
import "@fontsource/saira-semi-condensed/latin-500.css";
import "@fontsource/saira-semi-condensed/latin-600.css";
import "@fontsource/saira-semi-condensed/latin-700.css";
import "./style.css";
import { render } from "solid-js/web";
import { App } from "./ui/App";

const root = document.getElementById("app");
if (root) render(() => <App />, root);
