.text
        LI    R1, 5         ; n
        LI    R2, 1         ; acumulador
loop:   CMPI  R1, 1
        BLE   fin
        MUL   R2, R2, R1
        ADDI  R1, R1, -1
        JMP   loop
fin:    HALT                ; resultado: R2 = 120
