; suma de un arreglo de 4 palabras con puntero indirecto
        LDA #0
        STA suma
        LDA #4
        STA cont
bucle:  LDA cont
        JZ fin
        LDA [ptr]
        ADD suma
        STA suma
        LDA ptr
        ADD #2
        STA ptr
        LDA cont
        SUB #1
        STA cont
        JMP bucle
fin:    LDA suma
        HLT
suma:   .word 0
cont:   .word 0
ptr:    .word datos
datos:  .word 3
        .word 5
        .word 7
        .word 9
