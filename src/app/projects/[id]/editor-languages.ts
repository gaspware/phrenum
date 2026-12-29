import { cpp } from "@codemirror/lang-cpp";
import { css } from "@codemirror/lang-css";
import { go } from "@codemirror/lang-go";
import { html } from "@codemirror/lang-html";
import { java } from "@codemirror/lang-java";
import { javascript } from "@codemirror/lang-javascript";
import { json } from "@codemirror/lang-json";
import { markdown } from "@codemirror/lang-markdown";
import { php } from "@codemirror/lang-php";
import { python } from "@codemirror/lang-python";
import { rust } from "@codemirror/lang-rust";
import { sql } from "@codemirror/lang-sql";
import { vue } from "@codemirror/lang-vue";
import { xml } from "@codemirror/lang-xml";
import { yaml } from "@codemirror/lang-yaml";
import { StreamLanguage, type StreamParser } from "@codemirror/language";
import { csharp, dart, kotlin, objectiveC } from "@codemirror/legacy-modes/mode/clike";
import { dockerFile } from "@codemirror/legacy-modes/mode/dockerfile";
import { ruby } from "@codemirror/legacy-modes/mode/ruby";
import { shell } from "@codemirror/legacy-modes/mode/shell";
import { swift } from "@codemirror/legacy-modes/mode/swift";
import { toml } from "@codemirror/legacy-modes/mode/toml";
import { vb } from "@codemirror/legacy-modes/mode/vb";
import type { Extension } from "@codemirror/state";

const stream = <T>(parser: StreamParser<T>) => () => StreamLanguage.define(parser);

const LANGUAGES: [RegExp, () => Extension][] = [
  [/\.[cm]?js$|\.jsx$/i, () => javascript({ jsx: true })],
  [/\.[cm]?ts$/i, () => javascript({ typescript: true })],
  [/\.tsx$/i, () => javascript({ typescript: true, jsx: true })],
  [/\.py$/i, python],
  [/\.json$|\.osts$/i, json],
  [/\.(md|markdown)$/i, markdown],
  [/\.ya?ml$/i, yaml],
  [/\.(css|scss|less)$/i, css],
  [/\.(html?|svelte|astro)$/i, html],
  [/\.vue$/i, vue],
  [/\.(php|phtml)$/i, php],
  [/\.sql$/i, sql],
  [/\.java$/i, java],
  [/\.rs$/i, rust],
  [/\.(c|h|cc|cpp|cxx|hpp|hh|ino)$/i, cpp],
  [/\.(xml|svg|plist|xaml|csproj|gradle\.xml|storyboard)$/i, xml],
  [/\.(kt|kts)$/i, stream(kotlin)],
  [/\.cs$/i, stream(csharp)],
  [/\.dart$/i, stream(dart)],
  [/\.(m|mm)$/i, stream(objectiveC)],
  [/\.swift$/i, stream(swift)],
  [/\.toml$/i, stream(toml)],
  [/(^|\/)(Dockerfile|Containerfile)(\.[\w-]+)?$|\.dockerfile$/i, stream(dockerFile)],
  [/\.rb$|(^|\/)(Gemfile|Rakefile)$/i, stream(ruby)],
  [/\.(sh|bash|zsh)$/i, stream(shell)],
  [/\.go$/i, go],
  [/\.(bas|cls|frm|vba)$/i, stream(vb)],
];

export const languageFor = (path: string) => LANGUAGES.find(([pattern]) => pattern.test(path))?.[1]() ?? [];
