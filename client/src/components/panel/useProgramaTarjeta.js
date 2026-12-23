import { useEffect, useState } from "react";
import { leerPrograma, PROGRAMA_POR_DEFECTO } from "./tarjetaPanel";

/** Los interruptores de la tarjeta (compartidos, ver tarjetaPanel.js). */
export const useProgramaTarjeta = () => {
  const [programa, setPrograma] = useState(PROGRAMA_POR_DEFECTO);
  useEffect(() => {
    let vigente = true;
    leerPrograma().then((p) => vigente && setPrograma(p));
    return () => {
      vigente = false;
    };
  }, []);
  return programa;
};
