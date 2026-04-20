// src/types/global.d.ts or src/global.d.ts
export { };

declare global {
    interface Window {
        $3Dmol?: {
            createViewer: (
                element: HTMLElement,
                config: {
                    backgroundColor?: string | number;  // Allow both string and number
                    defaultcolors?: boolean;
                }
            ) => {
                addModel: (data: string, format: string) => void;
                setStyle: (selector: Record<string, unknown>, style: Record<string, unknown>) => void;
                zoomTo: () => void;
                render: () => void;
                clear: () => void;
                removeAllModels: () => void;
            };
        };
    }
}