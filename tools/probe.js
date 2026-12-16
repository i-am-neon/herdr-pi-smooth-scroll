import {appHome, watchFolder, readTextFile, writeTextFile} from "herdr";
import Conversation from "./glide.js";
export default class Probe extends Conversation {
  init(p,cx) {
    super.init(p,cx);
    const path = appHome() + "/probe";
    cx.spawn(async cx => {
      for (;;) {
        await watchFolder(path);
        const value = await readTextFile(path + "/request");
        if (!value || value === this.lastRequest) continue;
        this.lastRequest = value;
        const { key, id } = JSON.parse(value);
        if (key != null) this.wheel({delta:{x:0,y:-key}}, cx);
        await writeTextFile(path + "/" + id + ".json", JSON.stringify({
          y: this.y, line: this.line, count:this.rows.length, follow:this.follow,
          height:this.height, live:this.live, max:this.max(), px:this.px
        }), null);
      }
    });
  }
}
