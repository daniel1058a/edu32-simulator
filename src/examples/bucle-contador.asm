; bucle contador: cuenta de 0 a 10
        LDA #0
        STA cont
bucle:  LDA cont
        ADD #1
        STA cont
        CMP #10
        JNZ bucle
        HLT
cont:   .word 0
