"use client";
import HoldButton from "./components/kokonutui/hold-button";


export default function Example(){return (<>
<div className="flex flex-col items-center gap-3">
        <HoldButton />
        <HoldButton variant="green" />
        <HoldButton variant="grey" holdDuration={2000} />
    </div>
</>)}
