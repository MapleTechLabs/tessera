import { Resvg } from "@resvg/resvg-js"
import { execFileSync } from "node:child_process"
import { readFileSync, writeFileSync } from "node:fs"

// Package only the recorded pixels. Do not tween or resample between captures.
for (const [id, left, right] of [
  ["top","Web · Chromium","SwiftUI · macOS"],["bottom","Rune · Rust","Compose · Desktop"]
]) {
  const title = new Resvg(`<svg width="1776" height="66" xmlns="http://www.w3.org/2000/svg">
    <rect width="1776" height="66" fill="#22222b"/>
    <g font-family="Helvetica Neue" font-weight="bold" font-size="31" fill="white">
    <text x="20" y="44">${left}</text><text x="916" y="44">${right}</text></g></svg>`)
  writeFileSync("out/"+id+".png", title.render().asPng())
}
execFileSync("ffmpeg", ["-loglevel","error","-y",
  ...["web","swift","rune","compose"].flatMap(id=>["-framerate","30","-i","out/"+id+"/frame_%04d.png"]),
  "-loop","1","-framerate","30","-i","out/top.png","-loop","1","-framerate","30","-i","out/bottom.png",
  "-filter_complex", "[0:v]pad=896:584:0:0:0x22222b[w];[2:v]pad=896:584:0:0:0x22222b[r];"+
    "[w][1:v]hstack[t];[r][3:v]hstack[b];[4:v][t][5:v][b]vstack=inputs=4:shortest=1,format=yuv420p",
  "-an","-c:v","libx264","-crf","15","-movflags","+faststart","out/hosts.mp4"])
const movie = readFileSync("out/hosts.mp4").toString("base64")
const page = readFileSync("out/index.html","utf8")
const chooser=`<style>
nav {display:flex;gap:6px;align-items:center;margin-bottom:12px}
nav button {font:500 13px system-ui;background:transparent;color:inherit;border:1px solid #8886;
  border-radius:9px;padding:8px 12px;cursor:pointer}
nav button[aria-pressed=true] {background:#6841df;border-color:#6841df;color:white}
video {width:100%;border-radius:14px;aspect-ratio:1776/1300}
main[hidden],video[hidden] {display:none}
</style>
<nav aria-label="View"><button aria-pressed="true" id="live">Try Web</button>
<button aria-pressed="false" id="replay">Compare four hosts</button></nav>
<video hidden muted controls playsinline loop src="data:video/mp4;base64,${movie}"></video>`
const toggle=`<script>
const video=document.querySelector("video")
const liveTab=document.getElementById("live"),replayTab=document.getElementById("replay")
replayTab.onclick=()=>{
  root.style.visibility="hidden";root.style.position="absolute";root.inert=true
  video.hidden=false;video.playbackRate=.5;video.play()
  liveTab.ariaPressed="false";replayTab.ariaPressed="true"
}
liveTab.onclick=()=>{
  video.pause();video.hidden=true
  root.style.visibility="";root.style.position="";root.inert=false
  liveTab.ariaPressed="true";replayTab.ariaPressed="false"
}
</script>`
writeFileSync("out/showcase.html", page.replace("<main ",()=>chooser+"<main ")
  .replace("</body>",()=>toggle+"</body>"))
