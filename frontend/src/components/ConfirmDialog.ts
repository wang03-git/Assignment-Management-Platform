function choose(message: string, time?: string) {
  return new Promise<string | null>((resolve) => {
    const dialog = document.createElement("dialog");
    dialog.setAttribute("aria-label", "操作确认");
    const form = document.createElement("form");
    form.method = "dialog";
    const label = document.createElement("label");
    label.textContent = message;
    const input = document.createElement("input");
    if (time !== undefined) {
      input.type = "time";
      input.required = true;
      input.value = time;
      label.append(input);
    }
    const actions = document.createElement("div");
    actions.className = "bar";
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.autofocus = time === undefined;
    cancel.textContent = "取消";
    cancel.onclick = () => dialog.close();
    const accept = document.createElement("button");
    accept.value = "yes";
    accept.className = "primary";
    accept.textContent = "确定";
    actions.append(cancel, accept);
    form.append(label, actions);
    dialog.append(form);
    dialog.onclose = () => {
      dialog.remove();
      resolve(dialog.returnValue === "yes" ? input.value : null);
    };
    document.body.append(dialog);
    dialog.showModal();
  });
}
export async function confirmAction(message: string) {
  return (await choose(message)) !== null;
}
export function chooseTime(message: string, time: string) {
  return choose(message, time);
}
