"use client";
import CommandButton from "./components/kokonutui/command-button";


export default function Example(){return (<>
<div className="flex flex-wrap items-center justify-center gap-3">
        <CommandButton global={false} />
        <CommandButton shortcut="c">New issue</CommandButton>
        <CommandButton shortcut="shift+n">New project</CommandButton>
    </div>
</>)}
